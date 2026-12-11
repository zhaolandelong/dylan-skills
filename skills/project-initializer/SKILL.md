---
name: project-initializer
description: >-
  从零初始化软件项目的独立 AI Agent 工作体系，将口语化、碎片化项目描述转化为需求、架构、开发规范、任务和可独立运行的工作流文档。用于新项目启动、恢复未完成的初始化及初始化验收；不用于日常编码、老项目改造或工作流升级。Initialize greenfield projects from unstructured requirements and generate self-contained project instructions.
metadata:
  version: '1.0.0'
---
# Project Initializer

## 目标与边界
仅初始化项目工作体系，不实现业务代码、不安装依赖、不部署、不自动管理 Git。生成的项目不依赖本 Skill。默认使用用户语言，文件名、ID 和状态枚举保持标准。用户要求初始化即授权创建初始化记录和新文档，不代表授权实施业务代码。若仅讨论则不写文件。

## 执行入口
1. 确定项目根目录；只读检查现有文件（含隐藏文件，但不读取密钥内容）。读取 [初始化流程](references/initialization-workflow.md)，按其分类决定开始、恢复、停止或报告已初始化。不得覆盖不属于本次初始化的文件，不跟随指向项目外的符号链接。
2. 读取 [需求分析](references/requirement-analysis.md) 和 [决策规则](references/decision-policy.md)。从用户描述与资料提取信息，标记未知与推断，提出关键问题。必要时先建立 `docs/INITIALIZATION.md`（模板见 `assets/templates/INITIALIZATION.md`）以及临时 `AGENTS.md`，确保可恢复。每轮保存关键结论，等待用户回复时停止推进。
3. 按初始化就绪标准检查，向用户展示项目基线、范围、技术方向、风险、待定项与近期任务，取得明确确认。用户委托技术选型不等于确认整个基线。发现实质性不合理方案必须指出并讨论，未经明确解决不实施。
4. 读取 [文档生成规则](references/document-generation.md)，依照 `assets/templates/` 创建八个长期文档。`AGENTS.md` 和 `WORKFLOW.md` 为完整规范，直接复制，仅替换明确占位符；其余按模板填充，不编造事实。按需创建 ADR、SPEC、CHANGELOG。
5. 读取 [初始化验收](references/initialization-validation.md)，进行人工语义检查和可选脚本检查。失败则修复授权范围内的问题，保留进度，不宣称完成。成功后迁移待定项，归档初始化记录，更新 STATUS 与正式 AGENTS。仅报告真实结果；停止，等待后续开发指令（后续由项目文档指导）。

## 强制原则
- 用户意图优先；区分事实、推断、建议与授权；不以代码现状改写用户需求。
- 不因评分高而跳过关键阻塞、争议方案或授权检查。不得自行改变核心规则。
- 重复调用只恢复未完成的本体系初始化；已完成则报告，不覆盖；旧业务项目不接入。
- 不记录密钥、密码、令牌等敏感内容；示例不是用户需求。
- 无文件写权限则明确说明，不能报告初始化成功。

## 资源
- `assets/templates/`：完整规则与结构化文档模板，按需读取。
- `assets/examples/`：后端、前端、网页游戏示例，仅供参考。
- `scripts/validate_project.py`：可选、只读、Python 3.9+ 标准库检查；运行方式 `python <skill-path>/scripts/validate_project.py <project-root>`。无 Python 时人工检查，不阻塞。
