---
name: dylan-transcript-polish-md
description: 当用户提供字幕或 ASR 逐字稿 Markdown，并希望补标点、按语义分段、修正少量明显识别错误时使用。支持单文件或目录批处理，默认直接覆盖，也可输出到另一目录。
---

# dylan-transcript-polish-md

## 何时使用

- 用户已经有一个 Markdown 逐字稿文件，希望做“二次整理”
- 用户希望把某个目录下的一批逐字稿 Markdown 批量整理一遍
- 常见输入特征：一句一行、几乎无标点、无段落，或有少量识别错误
- 典型来源：`dylan-bili-to-md` 产出的字幕 Markdown、ASR 转写结果、手工整理前的逐字稿

## 输入

- 支持两种输入模式：
  - 单文件：本地 `.md` 文件路径
  - 目录批处理：一个目录路径，处理其中的 `.md` 文件
- 也可以直接提供 Markdown 内容，但若要回写文件，仍需确认目标路径
- 目录模式下，优先让用户明确：
  - 是否递归处理子目录；默认只处理当前目录下的 `.md`
  - 输出策略：直接覆盖原目录，或写到另一个输出目录
- 若用户明确要求“不要覆盖原文件”“另存一份”“保留备份”，按用户要求输出副本；否则默认直接覆盖原文件

## 批处理规则

- 输入为目录时，只处理 `.md` 文件；忽略非 Markdown 文件
- 若用户未要求递归，默认只处理目录当前层级
- 若用户要求输出到另一目录，保留源目录下的相对路径结构
- 默认不额外改名；输出文件名与输入文件名保持一致
- 若文档已带有本 skill 的“已处理标记”，默认直接跳过；只有当用户明确要求重跑、强制覆盖、重新整理时才再次处理
- 若目标文件已存在，遵循用户要求：
  - 用户要求覆盖：覆盖目标文件
  - 用户要求跳过已存在：跳过该文件
  - 用户未说明时：目录输出模式建议跳过已存在，原地覆盖模式按默认覆盖

## 已处理标记

- 每次成功整理并落盘后，都要写入“已处理标记”，方便后续识别
- 标记优先写入 YAML frontmatter：
  - `transcript_polished: true`
  - `transcript_polished_by: "dylan-transcript-polish-md"`
- 若原文件没有 frontmatter，可在文件开头加入固定注释标记：
  - `<!-- transcript_polished: true; by: dylan-transcript-polish-md -->`
- 后续再次处理时，先检查是否存在上述标记
- 默认行为：命中标记即跳过
- 只有当用户明确提出“重新整理”“强制重跑”“忽略已处理标记”“覆盖处理过的文件”等要求时，才允许忽略标记继续处理

## 执行协议

1. 先判断输入模式：
   - 单文件：只处理一个 Markdown
   - 目录：枚举待处理的 `.md` 文件列表
2. 无论单文件还是目录模式，都必须按“单文档独立处理”执行：
   - 一次只读取一个 Markdown
   - 处理完当前文档并写回后，立即清空当前文档上下文
   - 下一篇文档必须新起一个 subagent，或至少以全新上下文重新开始，不要把上一篇内容带入下一篇
3. 对每个文档分别执行：
   - 读取原 Markdown，识别并保留 frontmatter 与正文边界
   - 先检查“已处理标记”；若已命中且用户未要求重跑，则跳过当前文档
   - 仅整理正文中的逐字稿内容
   - 合并机械换行
   - 补齐最小必要标点
   - 按语义分段
   - 修正常见且显然的识别错误
   - 写回时补上“已处理标记”
4. 落盘策略：
   - 单文件模式：默认直接覆盖原文件；若用户要求保留原文件，再另存副本
   - 目录模式：若用户指定输出目录，则写入目标目录；否则按默认覆盖源文件
5. 全部文件处理完成后，再向调用方返回汇总结果
   - 单文件：返回最终文件路径
   - 目录模式：返回处理总数、成功数、跳过数、失败数，以及必要的文件列表

实现说明：

- 具体的润色提示词由 `scripts/core.mjs` 中的 `buildPolishPrompt()` 维护
- `SKILL.md` 只声明能力边界、调用方式、输入输出和执行协议，避免与脚本内提示词重复维护
- 若后续要调整“补标点 / 分段 / 纠错”的细节规则，应优先修改 `buildPolishPrompt()`，再视需要同步更新这里的高层描述

## 输出要求

- 默认只保留一个整理后的最终 `.md` 文件
- 除非用户明确要求，否则不要额外生成 `bak-*`、`*.polished.md` 或其他副本
- 返回结果时，明确告知最终文件路径；若是覆盖模式，返回原路径即可
- 目录模式下，返回批处理摘要，至少包含：
  - `total`
  - `processed`
  - `skipped`
  - `failed`
  - 必要时附 `items` 或失败明细

## 调用

本 skill 已提供可直接复用的脚本：

```bash
node skills/dylan-transcript-polish-md/scripts/transcript_polish_md.mjs "/abs/path/to/file.md"
```

```bash
node skills/dylan-transcript-polish-md/scripts/transcript_polish_md.mjs "/abs/path/to/dir"
```

```bash
node skills/dylan-transcript-polish-md/scripts/transcript_polish_md.mjs "/abs/path/to/dir" --recursive --force
```

```bash
node skills/dylan-transcript-polish-md/scripts/transcript_polish_md.mjs "/abs/path/to/dir" --out "/abs/path/to/out-dir" --on-conflict overwrite
```

参数说明：

- `--recursive`：目录模式下递归处理子目录
- `--force`：忽略已处理标记，强制重跑
- `--out <dir>`：输出到另一目录；会保留相对路径结构
- `--on-conflict skip|overwrite`：仅在 `--out` 模式下生效；默认 `skip`
- `--claude-path <path>`：指定 `claude` CLI 路径；默认 `claude`
- `--effort low|medium|high|xhigh|max`：控制 `claude --print` 的 effort；默认 `medium`

补充说明：

- 脚本底层通过 `claude --print` 顺序逐篇处理 Markdown
- 每篇文档都是独立的一次模型调用，符合本 skill 的“单文档独立处理”约束
- 若需要默认参数，可复制 `config.example.json` 为 `config.json` 后自行配置
