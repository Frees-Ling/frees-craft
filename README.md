# Frees Craft

**开发中 · 0.1.0-alpha.17 候选版**（2026-12-17）。本批重点是安装续传、Java 选择、启动与日志、存档保护、模组和更新可靠性。候选版不等于已发布版本；跨设备联机、真实大型整合包及原生升级尚未完成验收。查看 [PCL 功能对照与验收步骤](docs/15-pcl2-acceptance.md) 和 [本轮验证记录](PROGRESS.md)。

面向可信好友的 Minecraft Java 跨平台启动器二次开发工程。以 XMCL 为母体，目标是无需自建公网服务器、无需 Radmin VPN、无需公开大厅的私密联机；玩家电脑按需运行游戏服务端，持久化房间、统一整合包、版本化存档与授权迁移均以本地优先和 P2P 为原则。

## 开发与运行

- 上游 XMCL 已固定在 `upstream/xmcl`（commit 见 `upstream/XMCL_COMMIT`），不要重新克隆或覆盖。
- 根目录：`pnpm install && pnpm test`（核心身份/房间/整合包/快照/租约测试）。
- 桌面开发：`cd upstream/xmcl && pnpm install`，然后同时运行：
  - `pnpm --prefix=xmcl-keystone-ui dev`
  - `pnpm --prefix=xmcl-electron-app dev`
- 桌面回归：在根目录运行 `pnpm --dir upstream/xmcl run test:frees`，统一覆盖安装、启动、实例、房间同步、更新与界面状态。桌面测试使用合成数据、临时文件和回环服务；不要求真实账号。
- 独立 renderer 入口是 `upstream/xmcl/xmcl-keystone-ui/src/frees/index.ts`；旧的 XMCL 主界面路由与页面已删除。
- 进度与恢复点以 `PROGRESS.md` 为准；公开仓库 [Frees-Ling/frees-craft](https://github.com/Frees-Ling/frees-craft)。

## 文件索引

- `docs/FEATURE-MATRIX.md`：真实功能资产、状态及验收缺口
- `CLAUDE.md`：兼容工程入口，规则以 AGENTS.md 为准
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

软件版本以 `VERSION` 为准，`node tools/release/check-version.mjs` 检查包元数据一致。已确认的产品边界不得擅改；已实现与真实验收通过分别记录。签名更新私钥、第二台跨网络设备及 Windows 实机仍为最终验收所需条件。
