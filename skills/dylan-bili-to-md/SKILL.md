---
name: dylan-bili-to-md
description: 当用户提供 B 站视频链接并希望“下载/保存字幕”，或手动提供本地音频/视频文件并希望“转成文字 Markdown”时使用。字幕链路优先消费现成字幕；音频链路通过 OpenAI 兼容 ASR 服务转写。
---

# dylan-bili-to-md

## 能力

### 1. 视频 / 合集 URL -> 字幕优先，失败自动回退音频 ASR

- `url`（必填）：B 站视频或合集 URL
- 支持：`bilibili.com/video/BV...`、`b23.tv/...`、`space.bilibili.com/<mid>/lists/<season_id>`
- `--out <dir>`（可选）：输出目录。未传时使用 `config.json.outDir`
- `--cookie "<cookie>"`（可选）：需要登录态才能获取字幕时使用；也可写入 `config.json.cookie`
- `--base-url <url>` / `--model <name>` / `--api-key <key>` / `--lang <code>`（可选）：当视频无字幕时自动回退到音频下载 + ASR
- `--prefer-asr`（可选）：忽略现成字幕，直接走音频下载 + ASR；便于测试完整链路

输出：

- 单视频：写入一个 `.md` 到输出目录
- 合集：逐个视频写入 `.md`，stdout 返回 `items` 数组
- 文件开头包含 frontmatter：`article_id` / `title` / `source_url` / `fetched_at`
- stdout：单行 JSON：`{"path":"...","bvid":"...","cid":123,"lang":"...","source":"cc|ai|asr"}` 或 `{"mode":"collection","count":8,"items":[...]}`
- 若输出目录中已存在同名目标文件，则直接跳过下载/转写并返回现有路径；stdout 会带 `skipped: true`

调用：

```bash
node skills/dylan-bili-to-md/scripts/bili_to_txt.mjs "https://www.bilibili.com/video/BV..."
```

```bash
node skills/dylan-bili-to-md/scripts/bili_to_txt.mjs "https://space.bilibili.com/504934876/lists/7638935"
```

### 2. 视频 URL -> 下载音频并转 m4a

- `url`（必填）：B 站视频 URL（支持 `bilibili.com/video/BV...` 与 `b23.tv/...`）
- `--out <dir>`（可选）：输出目录。未传时使用 `config.json.outDir`
- `--cookie "<cookie>"`（可选）：需要登录态时使用；也可写入 `config.json.cookie`

输出：

- 下载原始音频流为 `.m4s`
- 再转出一个 `.m4a`
- stdout：单行 JSON：`{"path":"...m4a","rawPath":"...m4s","bvid":"...","cid":123,"audioId":30280,"source":"dash-audio"}`

调用：

```bash
node skills/dylan-bili-to-md/scripts/bili_download_audio.mjs "https://www.bilibili.com/video/BV..."
```

### 3. 本地媒体文件 -> ASR Markdown

- `input`（必填）：本地媒体文件路径
- 支持格式：`.m4s` `.m4a` `.mp3` `.wav` `.mp4` `.webm`
- `--out <dir>`（可选）：输出目录。未传时使用 `config.json.outDir`
- `--title "<title>"`（可选）：覆盖默认标题；默认取文件名
- `--base-url <url>`（可选）：OpenAI 兼容 ASR 服务地址；也可写入 `config.json.asr.baseUrl`
- `--api-key <key>`（可选）：ASR 服务 API Key；也可写入 `config.json.asr.apiKey`
- `--model <name>`（可选）：ASR 模型；默认读取 `config.json.asr.model`
- `--lang <code>`（可选）：语言提示；默认读取 `config.json.asr.language`

输出：

- 写入一个 `.md` 到输出目录
- frontmatter 包含：`article_id` / `title` / `source_file` / `source_type` / `transcribed_at` / `asr_backend` / `asr_model`
- stdout：单行 JSON：`{"path":"...","input":"...","mode":"asr","backend":"openai-compatible","model":"..."}`
- 上传前会自动压缩为适合 ASR 的单声道低码率音频；若仍超过 20MB，会自动切片上传并在全部分片完成后合并文字结果
- 若输出目录中已存在同名目标文件，则直接跳过转写并返回现有路径；stdout 会带 `skipped: true`

调用：

```bash
node skills/dylan-bili-to-md/scripts/audio_to_md.mjs "/path/to/audio.m4s"
```

## 调用协议

调用本 skill 时，只负责按输入类型选择并运行对应脚本。

1. 先判断输入类型：
   - B 站视频 / 合集 URL：走 `bili_to_txt.mjs`
   - 本地媒体文件：走 `audio_to_md.mjs`
2. 脚本职责：
   - 有现成字幕时，优先使用现成字幕生成 Markdown
   - 无现成字幕时，若已提供或已配置 ASR 参数，则下载音频并转写生成 Markdown
   - 若既无现成字幕也无可用 ASR 配置，明确报错，不要伪造完成结果
3. 脚本运行结束后，直接返回其产物和 stdout JSON，不再额外改写生成的 `.md`

补充约束：

- 本 skill 的完成标准是“脚本成功执行并产出文件/结果”
- 若用户后续希望对逐字稿做补标点、分段、纠错、覆盖回写，请改用 `dylan-transcript-polish-md`
- 需要单独排查音频链路时，再使用 `bili_download_audio.mjs` / `audio_to_md.mjs`

## 前置依赖

- 下载音频并转 `.m4a` 依赖系统已安装 `ffmpeg`
- 本地媒体转写前的音频压缩与切片依赖系统已安装 `ffmpeg`
- 音频转写依赖一个 OpenAI 兼容的 ASR 服务地址
