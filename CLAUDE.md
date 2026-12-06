# Frees Craft — Claude Code 项目指令

必须首先阅读 `AGENTS.md`、`README.md`、`PROMPT.md`、`PROGRESS.md`、`docs/*.md`，并检查 `schemas/` 和 `examples/`。`AGENTS.md` 是执行规则，`docs/` 是产品与技术规范，`PROGRESS.md` 是实际证据和恢复点。用户最新明确指令优先。若仓库尚无实现，从 D0 开始；否则接续首个未通过关卡。任何完成声明必须有可复现证据。不要把此工程包当作已完成源码。

## V1.1 独立产品与旧 UI 清理（用户最新指令，优先）

- Frees Craft 必须拥有唯一独立的 renderer 入口、Vue 路由、布局与异常状态；不得在任何加载/失败/空数据/初始化状态下显示 XMCL 旧产品界面。
- 旧 XMCL 页面、路由、导航、品牌、页面专属状态与无用依赖必须删除，不允许用隐藏、CSS 覆盖或禁用导航代替清理。
- 保留并解耦仍被使用的上游底层能力：游戏启动、Java、版本安装、加载器、实例、下载校验、整合包、进程管理、Electron/IPC 与合法 P2P 组件。
- 新 UI 必须连接真实 runtime 服务；未实现功能用 Frees Craft 风格明确状态，不伪造成功，也不回退到 XMCL。
- 品牌统一：窗口标题、应用名、图标、托盘、安装包、配置目录、应用标识与 Deep Link 使用 Frees Craft。
- 批次开发、增量检查；关键身份/存档/托管安全不变量保留测试。参照 `design/v1.1/`。
