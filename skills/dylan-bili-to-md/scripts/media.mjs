import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const SUPPORTED_MEDIA_EXTENSIONS = new Set([
  '.m4a',
  '.m4s',
  '.mp3',
  '.mp4',
  '.wav',
  '.webm',
]);

export const ASR_MAX_CHUNK_BYTES = 20 * 1024 * 1024;
export const ASR_TARGET_SAMPLE_RATE = 16000;
export const ASR_TARGET_CHANNELS = 1;
export const ASR_TARGET_BITRATE_KBPS = 24;
const ASR_SPLIT_SAFETY_RATIO = 0.92;

export function isSupportedMediaFile(inputPath) {
  const ext = path.extname(String(inputPath || '')).toLowerCase();
  return SUPPORTED_MEDIA_EXTENSIONS.has(ext);
}

export function needsPreprocess(inputPath) {
  return path.extname(String(inputPath || '')).toLowerCase() === '.m4s';
}

export async function prepareMediaInput({ inputPath, tmpDir = os.tmpdir() }) {
  const tempDir = await fs.mkdtemp(path.join(tmpDir, 'dylan-bili-audio-'));
  const baseName = path.basename(inputPath, path.extname(inputPath)) || 'audio';
  const outputPath = path.join(tempDir, `${baseName}.asr.m4a`);

  try {
    await convertMediaToAsrM4a({ inputPath, outputPath });
  } catch (error) {
    await fs.rm(tempDir, { recursive: true, force: true });
    throw error;
  }

  return {
    filePath: outputPath,
    cleanup: async () => {
      await fs.rm(tempDir, { recursive: true, force: true });
    },
  };
}

export function estimateAsrChunkDurationSeconds({
  maxChunkBytes = ASR_MAX_CHUNK_BYTES,
  bitrateKbps = ASR_TARGET_BITRATE_KBPS,
  safetyRatio = ASR_SPLIT_SAFETY_RATIO,
}) {
  const safeBytes = Math.floor(Number(maxChunkBytes) * Number(safetyRatio));
  const bitsPerSecond = Math.floor(Number(bitrateKbps) * 1000);
  if (!Number.isFinite(safeBytes) || safeBytes <= 0) {
    throw new Error('maxChunkBytes 必须是正数');
  }
  if (!Number.isFinite(bitsPerSecond) || bitsPerSecond <= 0) {
    throw new Error('bitrateKbps 必须是正数');
  }
  return Math.max(60, Math.floor((safeBytes * 8) / bitsPerSecond));
}

export function buildAsrSplitPlan({
  fileSizeBytes,
  maxChunkBytes = ASR_MAX_CHUNK_BYTES,
  bitrateKbps = ASR_TARGET_BITRATE_KBPS,
  safetyRatio = ASR_SPLIT_SAFETY_RATIO,
}) {
  const size = Number(fileSizeBytes);
  const limit = Number(maxChunkBytes);
  if (!Number.isFinite(size) || size <= 0) {
    return { needsSplit: false, segmentDurationSeconds: null };
  }
  if (!Number.isFinite(limit) || limit <= 0) {
    throw new Error('maxChunkBytes 必须是正数');
  }
  if (size <= limit) {
    return { needsSplit: false, segmentDurationSeconds: null };
  }
  return {
    needsSplit: true,
    segmentDurationSeconds: estimateAsrChunkDurationSeconds({
      maxChunkBytes: limit,
      bitrateKbps,
      safetyRatio,
    }),
  };
}

export async function splitAudioForTranscription({
  inputPath,
  maxChunkBytes = ASR_MAX_CHUNK_BYTES,
  workDir = path.dirname(inputPath),
}) {
  const stat = await fs.stat(inputPath);
  const plan = buildAsrSplitPlan({ fileSizeBytes: stat.size, maxChunkBytes });
  if (!plan.needsSplit) {
    return {
      chunkPaths: [inputPath],
      cleanup: async () => {},
    };
  }

  const splitRootDir = await fs.mkdtemp(path.join(workDir, 'chunks-'));
  const attemptDurations = [
    plan.segmentDurationSeconds,
    Math.max(60, Math.floor(plan.segmentDurationSeconds / 2)),
    Math.max(60, Math.floor(plan.segmentDurationSeconds / 4)),
  ];

  try {
    for (const segmentDurationSeconds of attemptDurations) {
      const chunkPaths = await createSegmentedAudioChunks({
        inputPath,
        outputDir: splitRootDir,
        segmentDurationSeconds,
      });
      const oversizedChunk = await findOversizedChunk(chunkPaths, maxChunkBytes);
      if (!oversizedChunk) {
        return {
          chunkPaths,
          cleanup: async () => {
            await fs.rm(splitRootDir, { recursive: true, force: true });
          },
        };
      }
    }
  } catch (error) {
    await fs.rm(splitRootDir, { recursive: true, force: true });
    throw error;
  }

  await fs.rm(splitRootDir, { recursive: true, force: true });
  throw new Error(`切分音频后仍存在超过 ${Math.floor(maxChunkBytes / 1024 / 1024)}MB 的分片`);
}

export async function convertMediaToM4a({ inputPath, outputPath }) {
  await runFfmpeg([
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    outputPath,
  ], '转 m4a');
}

export async function concatM4aFiles({ inputPaths, outputPath }) {
  const items = Array.isArray(inputPaths) ? inputPaths.filter(Boolean) : [];
  if (!items.length) {
    throw new Error('缺少需要拼接的音频文件');
  }
  if (items.length === 1) {
    await fs.copyFile(items[0], outputPath);
    return;
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dylan-bili-concat-'));
  const listPath = path.join(tempDir, 'inputs.txt');
  try {
    const listContent = items
      .map((p) => `file ${JSON.stringify(String(p))}`)
      .join('\n');
    await fs.writeFile(listPath, listContent + '\n', 'utf8');
    await runFfmpeg(
      ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outputPath],
      '拼接音频'
    );
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function convertMediaToAsrM4a({ inputPath, outputPath }) {
  await runFfmpeg([
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-ac',
    String(ASR_TARGET_CHANNELS),
    '-ar',
    String(ASR_TARGET_SAMPLE_RATE),
    '-c:a',
    'aac',
    '-b:a',
    `${ASR_TARGET_BITRATE_KBPS}k`,
    outputPath,
  ], '压缩音频');
}

async function createSegmentedAudioChunks({ inputPath, outputDir, segmentDurationSeconds }) {
  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(outputDir, { recursive: true });

  const outputPattern = path.join(outputDir, 'chunk-%03d.m4a');
  await runFfmpeg([
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-map',
    '0:a:0',
    '-f',
    'segment',
    '-segment_time',
    String(segmentDurationSeconds),
    '-reset_timestamps',
    '1',
    '-ac',
    String(ASR_TARGET_CHANNELS),
    '-ar',
    String(ASR_TARGET_SAMPLE_RATE),
    '-c:a',
    'aac',
    '-b:a',
    `${ASR_TARGET_BITRATE_KBPS}k`,
    outputPattern,
  ], '切分音频');

  const entries = (await fs.readdir(outputDir))
    .filter((name) => name.endsWith('.m4a'))
    .sort((a, b) => a.localeCompare(b));
  if (!entries.length) {
    throw new Error('切分音频失败：未生成任何分片');
  }
  return entries.map((name) => path.join(outputDir, name));
}

async function findOversizedChunk(chunkPaths, maxChunkBytes) {
  for (const chunkPath of chunkPaths) {
    const stat = await fs.stat(chunkPath);
    if (stat.size > maxChunkBytes) {
      return chunkPath;
    }
  }
  return null;
}

async function runFfmpeg(args, actionLabel) {
  await new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk || '');
    });

    child.on('error', (error) => {
      if (error && typeof error === 'object' && error.code === 'ENOENT') {
        reject(new Error(`需要 ffmpeg 才能${actionLabel}媒体文件；请先在系统中安装 ffmpeg`));
        return;
      }
      reject(error);
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      const snippet = String(stderr).replace(/\s+/g, ' ').trim().slice(0, 200);
      reject(new Error(`ffmpeg ${actionLabel}失败${snippet ? `: ${snippet}` : ''}`));
    });
  });
}
