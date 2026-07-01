import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mergeTranscriptionTexts } from '../skills/dylan-bili-to-md/scripts/asr.mjs';
import { resolveAsrOptions, resolveAudioTitle } from '../skills/dylan-bili-to-md/scripts/audio_to_md.mjs';
import { resolveTextOutputTarget, writeTextFile } from '../skills/dylan-bili-to-md/scripts/io.mjs';
import {
  ASR_MAX_CHUNK_BYTES,
  buildAsrSplitPlan,
  isSupportedMediaFile,
  needsPreprocess,
} from '../skills/dylan-bili-to-md/scripts/media.mjs';

test('isSupportedMediaFile accepts supported media extensions', () => {
  assert.equal(isSupportedMediaFile('/tmp/a.m4s'), true);
  assert.equal(isSupportedMediaFile('/tmp/a.mp3'), true);
  assert.equal(isSupportedMediaFile('/tmp/a.wav'), true);
  assert.equal(isSupportedMediaFile('/tmp/a.mp4'), true);
  assert.equal(isSupportedMediaFile('/tmp/a.txt'), false);
});

test('needsPreprocess only returns true for m4s', () => {
  assert.equal(needsPreprocess('/tmp/a.m4s'), true);
  assert.equal(needsPreprocess('/tmp/a.mp3'), false);
  assert.equal(needsPreprocess('/tmp/a.wav'), false);
});

test('resolveAudioTitle prefers cli title and falls back to filename', () => {
  assert.equal(
    resolveAudioTitle({ cliTitle: '自定义标题', inputPath: '/tmp/demo-audio.m4s' }),
    '自定义标题'
  );
  assert.equal(resolveAudioTitle({ cliTitle: '', inputPath: '/tmp/demo-audio.m4s' }), 'demo-audio');
});

test('resolveAsrOptions merges cli values over config', () => {
  const resolved = resolveAsrOptions({
    cliValues: {
      model: 'gpt-4o-mini-transcribe',
      'base-url': 'https://asr.example.com/',
      lang: 'en'
    },
    configAsr: {
      baseUrl: 'https://old.example.com',
      apiKey: 'secret',
      model: 'whisper-1',
      language: 'zh',
      timeoutMs: 123
    }
  });

  assert.deepEqual(resolved, {
    baseUrl: 'https://asr.example.com/',
    apiKey: 'secret',
    model: 'gpt-4o-mini-transcribe',
    language: 'en',
    prompt: '',
    timeoutMs: 123
  });
});

test('buildAsrSplitPlan keeps small files as single upload', () => {
  assert.deepEqual(
    buildAsrSplitPlan({ fileSizeBytes: 5 * 1024 * 1024 }),
    { needsSplit: false, segmentDurationSeconds: null }
  );
});

test('buildAsrSplitPlan splits files over limit and yields chunk duration', () => {
  const plan = buildAsrSplitPlan({ fileSizeBytes: ASR_MAX_CHUNK_BYTES + 1 });
  assert.equal(plan.needsSplit, true);
  assert.equal(Number.isInteger(plan.segmentDurationSeconds), true);
  assert.equal(plan.segmentDurationSeconds > 60, true);
});

test('mergeTranscriptionTexts joins chunk results with one trailing newline', () => {
  assert.equal(
    mergeTranscriptionTexts([' 第一段 ', '\n第二段\n', '', '第三段']),
    '第一段\n第二段\n第三段\n'
  );
});

test('resolveTextOutputTarget reports existing output file', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-md-'));
  try {
    const outputPath = await writeTextFile({
      outDir: dir,
      filename: 'exists.md',
      text: 'hello\n',
    });
    const target = await resolveTextOutputTarget({ outDir: dir, filename: 'exists.md' });
    assert.equal(target.exists, true);
    assert.equal(target.path, outputPath);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
