# Frees Craft — Claude Code 项目指令

必须首先阅读 `AGENTS.md`、`README.md`、`PROMPT.md`、`PROGRESS.md`、`VERSION`、`CHANGELOG.md`、`docs/*.md`，并检查 `schemas/` 和 `examples/`。`AGENTS.md` 是执行规则（含 V1.5 完整平台准则），`docs/` 是产品与技术规范，`PROGRESS.md` 是实际证据和恢复点。用户最新明确指令优先。若仓库尚无实现，从 D0 开始；否则接续首个未通过关卡。任何完成声明必须有可复现证据。不要把此工程包当作已完成源码。

V1.6 要点：V1.1 视觉规范已由 UI 2.0 替代；深色优先设计系统、统一组件、游戏库/向导/详情/私人世界/资源/下载/设置分职责；普通界面隐藏技术细节；所有按钮连接真实业务；同时继续修复多成员会话、主机唯一性、权威快照与整合包事务；实际运行 Electron 截图验收。

V1.5 要点：优先复用现有 XMCL 服务而非重写；版本/加载器元数据动态获取；Java 用上游兼容性判断；区分单人/托管/远程/正版启动；服务端支持 Vanilla/Forge/Fabric/NeoForge；模组与整合包优先复用 ModpackService/InstanceModsService/ModrinthV2Client；长任务后台化并显示真实进度；保持私有仓库、单写入租约、签名更新和 ACTIVE。

## V1.1 独立产品与旧 UI 清理（用户最新指令，优先）

- Frees Craft 必须拥有唯一独立的 renderer 入口、Vue 路由、布局与异常状态；不得在任何加载/失败/空数据/初始化状态下显示 XMCL 旧产品界面。
- 旧 XMCL 页面、路由、导航、品牌、页面专属状态与无用依赖必须删除，不允许用隐藏、CSS 覆盖或禁用导航代替清理。
- 保留并解耦仍被使用的上游底层能力：游戏启动、Java、版本安装、加载器、实例、下载校验、整合包、进程管理、Electron/IPC 与合法 P2P 组件。
- 新 UI 必须连接真实 runtime 服务；未实现功能用 Frees Craft 风格明确状态，不伪造成功，也不回退到 XMCL。
- 品牌统一：窗口标题、应用名、图标、托盘、安装包、配置目录、应用标识与 Deep Link 使用 Frees Craft。
- 批次开发、增量检查；关键身份/存档/托管安全不变量保留测试。参照 `design/v1.1/`。

## V1.2 代码库清理与工程优化（长期准则）

- 每个批次遵循 KISS/YAGNI/DRY/SSOT、Low Coupling/High Cohesion、Minimal Dependencies、Fail Explicitly。
- 以真实入口建立依赖地图；文件分类 KEEP/REUSE/REFACTOR/DELETE/DEFER；删除必须递归清理孤立组件、状态、IPC、类型、样式、资源和依赖。
- 不保留 old/legacy/backup 副本、双 UI/双业务实现、隐藏入口或 CSS 覆盖式旧功能；Git 历史保存旧代码。
- 只保留有价值的上游底层能力；删除旧产品 UI、品牌、服务集成与无效构建目标。保留许可证与来源。
- 清理不得删除身份私钥、房间授权、P2P 认证、路径安全、完整性校验、单写主/快照安全；数据清理与代码清理严格区分。
- 批次记录删除模块/文件数/依赖/行数与检查结果；轻量检查随开发，完整分析在里程碑。ACTIVE 保持，继续功能开发。
