# Project Initializer v2.0.0

从零初始化项目的 Agent Skill。一次初始化，项目文档独立运行。

## 安装
解压 ZIP，保留 `project-initializer/` 文件夹及内部结构。放入你的 Agent 支持的 Skills 目录，或者在支持 ZIP 导入的客户端中导入。不同客户端路径与激活方式不同，请以其文档为准。Skill 格式参考 https://agentskills.io/specification 。

## 调用
在新的项目根目录打开 Agent，明确调用 `project-initializer`，例如：

> 使用 project-initializer 初始化当前项目。我想做一个网页塔防游戏，支持自定义地图，电脑和手机都能玩，先做单机版，技术栈你帮我决定。

可以口语化描述。Agent 应整理需求、提出关键问题、等待基线确认，生成项目文档并验收；不会默认编码。后续新会话让 Agent 读取项目根目录的 AGENTS.md 即可，无需调用本 Skill。

## 输出
九份长期文档：AGENTS.md、README.md、docs/PRODUCT.md、ARCHITECTURE.md、CONVENTIONS.md、WORKFLOW.md、TASKS.md、STATUS.md、REQUIREMENTS.md（除 AGENTS.md、README.md 外均位于 docs/）。初始化记录归档到 docs/archive/INITIALIZATION.md；需求详情、任务详情按需创建；ADR、SPEC、CHANGELOG 按需生成。

## 可选检查
Python 3.9+：`python /path/to/project-initializer/scripts/validate_project.py /path/to/project`。初始化交接前可加 `--draft`。脚本只读，不依赖第三方库，检查文件、占位符、普通 Markdown 链接、任务状态和最终交接标志；不证明语义一致或真实 Agent 行为。

## 范围与限制
不支持老项目自动接入/迁移、日常开发 Skill、Git 自动化或复杂质量保障。旧项目如需迁移，可单独阅读 `docs/manual-migration-v1-to-v2.md`；该指南不属于 Skill 执行流程，Skill 不检测或消费它。已初始化项目再次调用只报告；未完成初始化可恢复。中文默认规则，项目内容可适配用户语言。评分是启发式，仍需真实 Agent 测试；文件规则不是强制执行沙箱。项目规则应由 Agent 读取并遵循。
