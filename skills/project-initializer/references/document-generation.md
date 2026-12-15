# 文档生成与归属

## 路径映射
| 模板（assets/templates/） | 项目目标路径 | 方式 |
|---|---|---|
| AGENTS.md | AGENTS.md | 原样复制，仅替换项目名称、类型占位符 |
| WORKFLOW.md | docs/WORKFLOW.md | 原样复制，完整规则 |
| README.md | README.md | 按项目填充 |
| PRODUCT.md | docs/PRODUCT.md | 按确认基线填充 |
| ARCHITECTURE.md | docs/ARCHITECTURE.md | 按技术方向填充 |
| CONVENTIONS.md | docs/CONVENTIONS.md | 按技术栈填充 |
| TASKS.md | docs/TASKS.md | 按近期计划填充 |
| STATUS.md | docs/STATUS.md | 真实工作快照 |
| REQUIREMENTS.md | docs/REQUIREMENTS.md | 需求池；初始化时可为空 |
| TASK.md | docs/tasks/TASK-xxx.md | 当前阶段任务详情，按任务创建 |
| REQUIREMENT.md | docs/requirements/REQ-xxx.md | 需求讨论/确认详情，按需创建 |

| INITIALIZATION.md | docs/INITIALIZATION.md | 初始化过程记录，完成后归档至 docs/archive/INITIALIZATION.md |
| CHANGELOG.md | docs/CHANGELOG.md | 有发布需求才创建 |
| ADR.md | docs/decisions/ADR-xxx-title.md | 重要决定才创建 |
| SPEC.md | docs/specs/SPEC-xxx-title.md | 复杂功能才创建 |

以上核心路径共九份长期文档；TASK.md、REQUIREMENT.md 是按需创建的记录模板，不计入长期文档数。

先核对所有目标路径，若存在非本次初始化文件则停止写入并报告，不覆盖。恢复时保留已写入内容并检查与基线一致；临时 AGENTS 仅在正式交接时替换。生成过程可分批，但必须记录实际进度。禁止将模板中的示例当需求；替换全部 `{{...}}` 占位符，未知信息明确 TBD、未实现、未验证或不适用。保留核心章节，条件性章节按项目增删。正式规则不允许引用 Skill、外部模板或安装路径；所有日常需用的规范应在项目内。长期文档需遵循 WORKFLOW 的信息归属与更新矩阵。

将已确认内容、有效授权、未解决问题与相关假设迁移到各自归属文档；初始化记录是历史而非当前事实。README 仅写真实可用功能和命令；ARCHITECTURE 区分 PLANNED、IMPLEMENTED、DEPRECATED、TBD；TASKS 不把计划标记 DONE。初始化不产生业务实现。最终 STATUS 应明确尚未开发、下一任务、当前执行授权（通常无）。
