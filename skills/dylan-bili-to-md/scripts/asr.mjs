import fs from 'node:fs/promises';
import path from 'node:path';
import { prepareMediaInput, splitAudioForTranscription } from './media.mjs';

const CONTENT_TYPES = {
  '.m4a': 'audio/mp4',
  '.m4s': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
};

export async function transcribeAudioWithOpenAICompatible({
  filePath,
  baseUrl,
  apiKey = '',
  model,
  language = '',
  prompt = '',
  timeoutMs = 300_000,
  logger = null,
}) {
  const normalizedBaseUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!normalizedBaseUrl) {
    throw new Error('缺少 ASR 服务地址：请通过 --base-url 或 config.json.asr.baseUrl 提供');
  }
  if (!String(model || '').trim()) {
    throw new Error('缺少 ASR 模型：请通过 --model 或 config.json.asr.model 提供');
  }

  let prepared;
  let chunked;
  try {
    prepared = await prepareMediaInput({ inputPath: filePath });
    const preparedStat = await fs.stat(prepared.filePath);
    logger?.(`压缩后的音频大小: ${formatBytes(preparedStat.size)} (${path.basename(prepared.filePath)})`);
    chunked = await splitAudioForTranscription({ inputPath: prepared.filePath });
    if (chunked.chunkPaths.length > 1) {
      logger?.(`音频超过上传阈值，拆分为 ${chunked.chunkPaths.length} 个分片后依次调用 ASR`);
    }
    const results = [];
    for (const [index, chunkPath] of chunked.chunkPaths.entries()) {
      results.push(await transcribePreparedAudioChunk({
        filePath: chunkPath,
        baseUrl: normalizedBaseUrl,
        apiKey,
        model,
        language,
        prompt,
        timeoutMs,
        logger,
        chunkIndex: index,
        chunkCount: chunked.chunkPaths.length,
      }));
    }
    const first = results[0];
    return {
      text: mergeTranscriptionTexts(results.map((item) => item.text)),
      model: String(first?.model || model).trim(),
      backend: 'openai-compatible',
      language: String(first?.language || language || '').trim(),
      raw: results.length === 1 ? first?.raw : { chunks: results.map((item) => item.raw) },
    };
  } finally {
    await chunked?.cleanup?.();
    await prepared?.cleanup?.();
  }
}

export function mergeTranscriptionTexts(textItems) {
  const merged = (Array.isArray(textItems) ? textItems : [])
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .join('\n');
  if (!merged) {
    throw new Error('ASR 响应缺少 text 字段或文本为空');
  }
  return `${merged}\n`;
}

async function transcribePreparedAudioChunk({
  filePath,
  baseUrl,
  apiKey = '',
  model,
  language = '',
  prompt = '',
  timeoutMs = 300_000,
  logger = null,
  chunkIndex = 0,
  chunkCount = 1,
}) {
  const fileBuffer = await fs.readFile(filePath);
  logger?.(
    `调用 ASR 服务前: 上传第 ${chunkIndex + 1}/${chunkCount} 个音频` +
      `，大小 ${formatBytes(fileBuffer.byteLength)}，文件 ${path.basename(filePath)}`
  );
  const formData = new FormData();
  const blob = new Blob([fileBuffer], { type: guessContentType(filePath) });
  formData.append('file', blob, path.basename(filePath));
  formData.append('model', String(model).trim());
  if (String(language || '').trim()) formData.append('language', String(language).trim());
  if (String(prompt || '').trim()) formData.append('prompt', String(prompt).trim());

  const headers = {};
  if (String(apiKey || '').trim()) {
    headers.authorization = `Bearer ${String(apiKey).trim()}`;
  }

  const response = await fetch(`${baseUrl}/v1/audio/transcriptions`, {
    method: 'POST',
    headers,
    body: formData,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const snippet = compactText(await response.text());
    throw new Error(`ASR 请求失败: ${response.status}${snippet ? ` ${snippet}` : ''}`);
  }

  const responseText = await response.text();
  let data;
  try {
    data = JSON.parse(responseText);
  } catch {
    const snippet = compactText(responseText);
    throw new Error(`ASR 响应不是合法 JSON${snippet ? `: ${snippet}` : ''}`);
  }

  const text = String(data?.text || '').trim();
  if (!text) {
    throw new Error('ASR 响应缺少 text 字段或文本为空');
  }

  return {
    text,
    model: String(data?.model || model).trim(),
    language: String(data?.language || language || '').trim(),
    raw: data,
  };
}

function guessContentType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

function compactText(input) {
  return String(input || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function formatBytes(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size < 0) return '0 B';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}
