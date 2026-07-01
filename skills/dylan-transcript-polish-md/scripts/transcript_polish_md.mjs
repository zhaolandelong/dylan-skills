#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  processMarkdownInput,
  readJsonFile,
  normalizeOnConflict,
} from './core.mjs';

export async function main(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      recursive: { type: 'boolean' },
      force: { type: 'boolean' },
      rerun: { type: 'boolean' },
      'on-conflict': { type: 'string' },
      'claude-path': { type: 'string' },
      effort: { type: 'string' },
    },
  });

  const inputArg = positionals[0];
  if (!inputArg) {
    throw new Error('缺少输入路径参数：请传 Markdown 文件或目录路径');
  }

  const inputPath = path.resolve(process.cwd(), inputArg);
  const stat = await fs.stat(inputPath).catch(() => null);
  if (!stat) {
    throw new Error(`输入路径不存在: ${inputPath}`);
  }

  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const skillRoot = path.resolve(scriptDir, '..');
  const configPath = path.join(skillRoot, 'config.json');
  const config = await readJsonFile(configPath);

  const outDir = pickOutDir({
    cliOutDir: values.out,
    configOutDir: config?.outDir,
    cwd: process.cwd(),
    homeDir: os.homedir(),
  });
  const recursive = values.recursive ?? toBoolean(config?.recursive, false);
  const force = values.force || values.rerun || toBoolean(config?.force, false);
  const onConflict = normalizeOnConflict(
    values['on-conflict'] || config?.onConflict,
    outDir ? 'skip' : 'overwrite'
  );
  const claudePath = String(values['claude-path'] || config?.claudePath || 'claude').trim() || 'claude';
  const effort = normalizeEffort(values.effort || config?.effort || 'medium');

  log(`输入: ${inputPath}`);
  if (stat.isDirectory()) log(`目录模式: ${recursive ? '递归' : '当前层级'}`);
  log(`输出: ${outDir || '原地覆盖'}`);
  log(`冲突策略: ${onConflict}`);
  log(`重跑: ${force ? '是' : '否'}`);
  log(`Claude CLI: ${claudePath}`);
  log(`effort: ${effort}`);

  const result = await processMarkdownInput({
    inputPath,
    outputDir: outDir,
    recursive,
    force,
    onConflict,
    processorOptions: {
      claudePath,
      effort,
      cwd: process.cwd(),
      env: process.env,
    },
  });

  process.stdout.write(`${JSON.stringify(result)}\n`);
}

function pickOutDir({ cliOutDir, configOutDir, cwd, homeDir }) {
  const raw = String(cliOutDir || configOutDir || '').trim();
  if (!raw) return '';
  if (raw.startsWith('~/')) return path.join(homeDir, raw.slice(2));
  return path.resolve(cwd, raw);
}

function normalizeEffort(value) {
  const normalized = String(value || 'medium').trim().toLowerCase();
  const allowed = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
  if (!allowed.has(normalized)) {
    throw new Error(`不支持的 effort: ${normalized}，仅支持 low|medium|high|xhigh|max`);
  }
  return normalized;
}

function toBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

function log(message) {
  process.stderr.write(`[transcript-polish-md] ${message}\n`);
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return pathToFileURL(path.resolve(entry)).href === import.meta.url;
}

if (isMainModule()) {
  await main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
