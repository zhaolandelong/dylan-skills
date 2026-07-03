import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const POLISHED_COMMENT = '<!-- transcript_polished: true; by: dylan-transcript-polish-md -->';
export const POLISHED_BY = 'dylan-transcript-polish-md';
const POLISH_RULES = [
  '1. 只做最小必要修正：补标点、按语义分段、修正少量明显的错别字 / 同音字 / 名词误识别。',
  '2. 段落之间空一行，不要每句一行；若正文已经可读，去掉不必要的语气词，只做极少量修正，不要过度改写。',
  '3. 保留已有 Markdown 结构：标题、列表、代码块、链接、图片、引用、URL 都要保留；仅整理其中的逐字稿正文。',
  '4. 不扩写、不总结、不新增标题、目录、免责声明、说明文字，也不要删除原有信息。',
  '5. 数字、日期、金额、单位、公式、代码、URL、邮箱不要随意改动。',
  '6. 只返回整理后的最终正文本身，不要输出解释，不要输出代码块围栏，不要输出任何额外说明。',
];

export function hasPolishedMarker(markdown) {
  const text = String(markdown || '');
  return (
    /(^|\n)transcript_polished\s*:\s*true\b/.test(text) ||
    text.trimStart().startsWith(POLISHED_COMMENT)
  );
}

export function splitFrontmatter(markdown) {
  const text = String(markdown || '');
  if (!text.startsWith('---\n')) {
    return { frontmatter: '', body: text };
  }

  const match = text.match(/^---\n[\s\S]*?\n---\n?/);
  if (!match) {
    return { frontmatter: '', body: text };
  }

  return {
    frontmatter: match[0],
    body: text.slice(match[0].length),
  };
}

export function unwrapClaudeOutput(output) {
  const text = String(output || '').trim();
  const fenced = text.match(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/i);
  if (fenced) return fenced[1];
  return text;
}

export function injectPolishedMarker({ frontmatter, body }) {
  const normalizedBody = String(body || '');
  if (frontmatter) {
    if (hasPolishedMarker(frontmatter)) {
      return frontmatter + normalizedBody;
    }

    const nextFrontmatter = frontmatter.replace(
      /\n---\n?$/,
      `\ntranscript_polished: true\ntranscript_polished_by: "${POLISHED_BY}"\n---\n`
    );
    return nextFrontmatter + normalizedBody;
  }

  return `${POLISHED_COMMENT}\n\n${normalizedBody.replace(/^\n+/, '')}`;
}

export function buildPolishPrompt({ body }) {
  return [
    '你是一个 Markdown 逐字稿整理助手。',
    '下面给你的内容是一个 Markdown 文档的正文部分，不包含 YAML frontmatter。',
    '你的任务是把 ASR / 字幕逐字稿整理成更可读的 Markdown 正文。',
    '',
    '严格遵守这些规则：',
    ...POLISH_RULES,
    '',
    '正文开始：',
    '<<<TRANSCRIPT_BODY',
    String(body || ''),
    'TRANSCRIPT_BODY>>>',
  ].join('\n');
}

export async function callClaudePolisher({
  body,
  claudePath = 'claude',
  effort = 'medium',
  cwd = process.cwd(),
  env = process.env,
}) {
  const prompt = buildPolishPrompt({ body });
  const args = ['--print', '--bare'];
  if (String(effort || '').trim()) {
    args.push('--effort', String(effort).trim());
  }

  return await new Promise((resolve, reject) => {
    const child = spawn(claudePath, args, {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks = [];
    const stderrChunks = [];

    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    child.on('error', (error) => {
      reject(
        new Error(
          `调用 Claude CLI 失败: ${error instanceof Error ? error.message : String(error)}`
        )
      );
    });

    child.on('close', (code) => {
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (code !== 0) {
        reject(
          new Error(
            `Claude CLI 执行失败: ${String(stderr || stdout || `exit code ${code}`).trim()}`
          )
        );
        return;
      }
      resolve(unwrapClaudeOutput(stdout));
    });

    child.stdin.end(prompt, 'utf8');
  });
}

export async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function readJsonFile(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function collectMarkdownFiles(inputPath, { recursive = false } = {}) {
  const stat = await fs.stat(inputPath);
  if (stat.isFile()) {
    if (!inputPath.toLowerCase().endsWith('.md')) {
      throw new Error(`输入文件不是 Markdown: ${inputPath}`);
    }
    return [path.resolve(inputPath)];
  }

  if (!stat.isDirectory()) {
    throw new Error(`输入路径既不是文件也不是目录: ${inputPath}`);
  }

  const result = [];
  await walkDirectory(path.resolve(inputPath), { recursive, result });
  result.sort((a, b) => a.localeCompare(b, 'zh-CN'));
  return result;
}

async function walkDirectory(dirPath, { recursive, result }) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      result.push(fullPath);
      continue;
    }
    if (recursive && entry.isDirectory()) {
      await walkDirectory(fullPath, { recursive, result });
    }
  }
}

export function resolveOutputPath({ sourcePath, inputRoot, outputDir }) {
  if (!outputDir) return sourcePath;
  const relPath = inputRoot
    ? path.relative(inputRoot, sourcePath)
    : path.basename(sourcePath);
  return path.join(outputDir, relPath);
}

export function normalizeOnConflict(value, fallback = 'skip') {
  const normalized = String(value || fallback || 'skip').trim().toLowerCase();
  if (normalized === 'skip' || normalized === 'overwrite') return normalized;
  throw new Error(`不支持的冲突策略: ${normalized}，仅支持 skip | overwrite`);
}

export async function processMarkdownFile({
  sourcePath,
  targetPath,
  force = false,
  onConflict = 'overwrite',
  processor = callClaudePolisher,
  processorOptions = {},
}) {
  const sourceMarkdown = await fs.readFile(sourcePath, 'utf8');
  if (!force && hasPolishedMarker(sourceMarkdown)) {
    return {
      status: 'skipped',
      reason: 'already_polished',
      sourcePath,
      path: targetPath,
    };
  }

  if (targetPath !== sourcePath && onConflict === 'skip' && (await fileExists(targetPath))) {
    return {
      status: 'skipped',
      reason: 'target_exists',
      sourcePath,
      path: targetPath,
    };
  }

  const { frontmatter, body } = splitFrontmatter(sourceMarkdown);
  const polishedBody = String(body || '').trim()
    ? await processor({ body, sourcePath, targetPath, ...processorOptions })
    : body;
  const outputMarkdown = injectPolishedMarker({ frontmatter, body: normalizedBody(polishedBody) });

  await ensureDir(path.dirname(targetPath));
  await fs.writeFile(targetPath, outputMarkdown, 'utf8');

  return {
    status: 'processed',
    sourcePath,
    path: targetPath,
  };
}

/**
 * Read only the first N bytes of a file — avoids reading the entire file
 * just for marker detection.
 */
export async function readFileHeader(filePath, maxBytes = 1024) {
  try {
    const fd = await fs.open(filePath, 'r');
    try {
      const buf = Buffer.alloc(maxBytes);
      const { bytesRead } = await fd.read(buf, 0, maxBytes, 0);
      return buf.toString('utf8', 0, bytesRead);
    } finally {
      await fd.close();
    }
  } catch {
    return '';
  }
}

/**
 * From a list of file paths, return only the ones that do NOT have the
 * polished marker. Reads just the header (first 512 bytes) of each file.
 */
export async function filterPolishedFiles(filePaths) {
  const result = [];
  for (const fp of filePaths) {
    const header = await readFileHeader(fp);
    if (!hasPolishedMarker(header)) result.push(fp);
  }
  return result;
}

export async function processMarkdownInput({
  inputPath,
  outputDir = '',
  recursive = false,
  force = false,
  onConflict,
  processor = callClaudePolisher,
  processorOptions = {},
}) {
  const absInputPath = path.resolve(inputPath);
  const files = await collectMarkdownFiles(absInputPath, { recursive });
  const stat = await fs.stat(absInputPath);
  const inputRoot = stat.isDirectory() ? absInputPath : path.dirname(absInputPath);
  const effectiveOnConflict = normalizeOnConflict(
    onConflict,
    outputDir ? 'skip' : 'overwrite'
  );

  // Pre-filter: read just the first 512 bytes per file to detect the polished
  // marker, instead of reading the full file later only to skip it.
  const filesToProcess = force ? files : await filterPolishedFiles(files);
  const polishedSet = new Set(filesToProcess);
  const alreadyPolishedFiles = files.filter(f => !polishedSet.has(f));

  const items = [];
  let processed = 0;
  let skipped = alreadyPolishedFiles.length;
  let failed = 0;

  // Record pre-filtered skips so the result includes them
  for (const sourcePath of alreadyPolishedFiles) {
    items.push({
      status: 'skipped',
      reason: 'already_polished',
      sourcePath,
      path: resolveOutputPath({
        sourcePath,
        inputRoot,
        outputDir: outputDir ? path.resolve(outputDir) : '',
      }),
    });
  }

  for (const sourcePath of filesToProcess) {
    const targetPath = resolveOutputPath({
      sourcePath,
      inputRoot,
      outputDir: outputDir ? path.resolve(outputDir) : '',
    });

    try {
      const result = await processMarkdownFile({
        sourcePath,
        targetPath,
        force: true, // already verified no marker in pre-filter
        onConflict: effectiveOnConflict,
        processor,
        processorOptions,
      });
      items.push(result);
      if (result.status === 'processed') processed += 1;
      else skipped += 1;
    } catch (error) {
      failed += 1;
      items.push({
        status: 'failed',
        sourcePath,
        path: targetPath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    mode: stat.isDirectory() ? 'directory' : 'file',
    total: files.length,
    processed,
    skipped,
    failed,
    items,
  };
}

function normalizedBody(body) {
  const text = String(body || '').replace(/\r\n/g, '\n');
  if (!text) return text;
  return text.endsWith('\n') ? text : `${text}\n`;
}
