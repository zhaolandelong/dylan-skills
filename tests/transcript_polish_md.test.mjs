import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  POLISHED_COMMENT,
  buildPolishPrompt,
  collectMarkdownFiles,
  hasPolishedMarker,
  injectPolishedMarker,
  processMarkdownInput,
  splitFrontmatter,
  unwrapClaudeOutput,
} from '../skills/dylan-transcript-polish-md/scripts/core.mjs';

test('hasPolishedMarker detects frontmatter field and comment marker', () => {
  assert.equal(hasPolishedMarker('---\ntranscript_polished: true\n---\nhello\n'), true);
  assert.equal(hasPolishedMarker(`${POLISHED_COMMENT}\n\nhello\n`), true);
  assert.equal(hasPolishedMarker('---\ntitle: "x"\n---\nhello\n'), false);
});

test('splitFrontmatter preserves frontmatter and body', () => {
  const markdown = ['---', 'title: "demo"', '---', '', '# Title', '', 'hello', ''].join('\n');
  const result = splitFrontmatter(markdown);
  assert.equal(result.frontmatter, '---\ntitle: "demo"\n---\n');
  assert.equal(result.body, '\n# Title\n\nhello\n');
});

test('injectPolishedMarker appends marker fields into existing frontmatter', () => {
  const result = injectPolishedMarker({
    frontmatter: '---\ntitle: "demo"\n---\n',
    body: 'hello\n',
  });
  assert.match(result, /title: "demo"/);
  assert.match(result, /transcript_polished: true/);
  assert.match(result, /transcript_polished_by: "dylan-transcript-polish-md"/);
  assert.ok(result.endsWith('hello\n'));
});

test('injectPolishedMarker prepends comment marker when no frontmatter', () => {
  const result = injectPolishedMarker({ frontmatter: '', body: '# Hello\n' });
  assert.equal(result, `${POLISHED_COMMENT}\n\n# Hello\n`);
});

test('unwrapClaudeOutput strips fenced markdown wrapper', () => {
  assert.equal(unwrapClaudeOutput('```markdown\nhello\n```'), 'hello');
  assert.equal(unwrapClaudeOutput('hello\n'), 'hello');
});

test('buildPolishPrompt contains transcript body marker', () => {
  const prompt = buildPolishPrompt({ body: '# Hello\nworld\n' });
  assert.match(prompt, /<<<TRANSCRIPT_BODY/);
  assert.match(prompt, /# Hello/);
  assert.match(prompt, /只返回整理后的最终正文本身/);
  assert.match(prompt, /段落之间空一行，不要每句一行/);
});

test('collectMarkdownFiles respects recursive option', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'transcript-polish-'));
  try {
    await fs.writeFile(path.join(dir, 'a.md'), '# A\n', 'utf8');
    await fs.writeFile(path.join(dir, 'b.txt'), 'b', 'utf8');
    await fs.mkdir(path.join(dir, 'nested'));
    await fs.writeFile(path.join(dir, 'nested', 'c.md'), '# C\n', 'utf8');

    const nonRecursive = await collectMarkdownFiles(dir, { recursive: false });
    const recursive = await collectMarkdownFiles(dir, { recursive: true });

    assert.equal(nonRecursive.length, 1);
    assert.equal(recursive.length, 2);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('processMarkdownInput rewrites markdown sequentially and preserves relative path in output dir', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'transcript-polish-'));
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'transcript-polish-out-'));

  try {
    const srcDir = path.join(dir, 'src');
    await fs.mkdir(path.join(srcDir, 'nested'), { recursive: true });
    await fs.writeFile(
      path.join(srcDir, 'a.md'),
      ['---', 'title: "A"', '---', '', 'hello world', ''].join('\n'),
      'utf8'
    );
    await fs.writeFile(
      path.join(srcDir, 'nested', 'b.md'),
      ['---', 'title: "B"', 'transcript_polished: true', '---', '', 'done', ''].join('\n'),
      'utf8'
    );

    const result = await processMarkdownInput({
      inputPath: srcDir,
      outputDir: outDir,
      recursive: true,
      force: false,
      processor: async ({ body }) => body.toUpperCase(),
    });

    assert.equal(result.total, 2);
    assert.equal(result.processed, 1);
    assert.equal(result.skipped, 1);
    assert.equal(result.failed, 0);

    const targetPath = path.join(outDir, 'a.md');
    const targetNested = path.join(outDir, 'nested', 'b.md');
    const next = await fs.readFile(targetPath, 'utf8');
    assert.match(next, /HELLO WORLD/);
    assert.match(next, /transcript_polished: true/);
    assert.equal(await fs.stat(targetNested).catch(() => null), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(outDir, { recursive: true, force: true });
  }
});

test('processMarkdownInput can force rerun already polished documents', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'transcript-polish-force-'));
  try {
    const filePath = path.join(dir, 'a.md');
    await fs.writeFile(
      filePath,
      ['---', 'title: "A"', 'transcript_polished: true', '---', '', 'hello', ''].join('\n'),
      'utf8'
    );

    const result = await processMarkdownInput({
      inputPath: filePath,
      force: true,
      processor: async () => 'HELLO\n',
    });

    assert.equal(result.mode, 'file');
    assert.equal(result.processed, 1);
    const next = await fs.readFile(filePath, 'utf8');
    assert.match(next, /HELLO/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
