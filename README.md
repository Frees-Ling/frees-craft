# Frees Craft — 工程启动包 v1.0

状态：ACTIVE / D2 进行中（2026-12-07）——D0 上游固定与双端手动 SDP 探针已实测；D1 身份与登录名网关已通过真实 1.20.1 离线服务端；D2 房间签名 manifest/邀请/撤销核心逻辑完成。完整 GUI 客户端、正版在线、规则写入、双网络与 UI 尚未验证。证据见 `docs/00-d0-verification.md`、`docs/08-d1-identity-gateway.md`、`docs/09-d2-room-authorization.md` 与 `PROGRESS.md`。

面向可信好友的 Minecraft Java 跨平台启动器二次开发工程。以 XMCL 为母体，目标是无需自建公网服务器、无需 Radmin VPN、无需公开大厅的私密联机；玩家电脑按需运行游戏服务端，持久化房间、统一整合包、版本化存档与授权迁移均以本地优先和 P2P 为原则。

## 使用方式

1. 解压整个目录；终端进入 `Frees-Craft`。这是设计与开发启动包，不包含 XMCL 源码或已经实现的启动器。
2. 已安装 Claude Code 时，执行 `source scripts/deepseek-env.sh`，按提示输入自己的 DeepSeek API Key（不落盘）。然后执行 `claude`。
3. 粘贴 `PROMPT.md` 的全文。Claude Code 默认读取根目录 `CLAUDE.md`，该文件要求阅读 `AGENTS.md` 及所有规范。
4. 第一阶段由代理检查 Git、工具链、磁盘、XMCL 上游分支和许可证，然后将上游固定到明确 commit 并集成进当前仓库。不要覆盖本目录内已有规范。先验证网络关键路径，再继续开发。
5. 后续会话直接运行 `claude` 并使用 PROMPT.md 的恢复指令；进度以 `PROGRESS.md` 为准，而不是聊天历史。

## 文件索引

- `CLAUDE.md`：Claude Code 自动加载的项目指令
- `AGENTS.md`：通用开发代理约束与执行规则
- `PROMPT.md`：可直接粘贴的完整主任务提示词与恢复提示词
- `PROGRESS.md`：持久化进度与下一步
- `docs/01-product.md`：产品功能及边界
- `docs/02-architecture.md`：模块、数据模型、架构决策
- `docs/03-network-identity.md`：无自建服务器、离线身份与隧道安全
- `docs/04-world-consistency.md`：存档一致性、主机选举与故障恢复
- `docs/05-pack-management.md`：整合包版本、差异同步、导入导出
- `docs/06-delivery.md`：开发计划、测试与验收
- `docs/07-upstream.md`：开源参考与核验关卡
- `schemas/`、`examples/`：非最终协议的机器可读初稿与示例
- `scripts/deepseek-env.sh`：Claude Code 的 DeepSeek 环境变量

本包中的项目名、默认值、阶段划分与候选技术为提案；已确认的用户约束不得擅改。所有尚未验证的功能均不得标记已完成。
