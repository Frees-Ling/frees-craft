# PROGRESS — 持久化开发检查点

- 目标：ACTIVE
- 日期：2026-12-07
- 当前阶段：V1.1 独立 UI 与旧界面清理完成；D2 桌面房间管理已接入；D3 整合包核心+发布 UI 完成；D4/D5 核心模块已实现，runtime/会话/双网络未完成
- 软件版本：`0.1.0-alpha.1`（`VERSION`、包版本、`CHANGELOG.md`）
- 当前提交：`aee8066`（独立 UI、D2 会话、D3-D5 核心、真实 1.20.1 服务端）
- 测试：根 `pnpm test` 14 files / 57 tests；`xmcl-runtime check`、`xmcl-keystone-ui check` 通过
- 上游：`Voxelum/x-minecraft-launcher` @ `60df9b32e7197a94ac3c3ed3915da2e66bed8c05`，v0.75.0，MIT，vendored 于 `upstream/xmcl`
- 远端：https://github.com/Frees-Ling/frees-craft（private）；仅推送该私有仓库
- 当前提交：`d611d95`（D0 实现 `11dc1ea` + CI 修复 `d611d95`）
- 本包已提供：产品规范、开发代理规则、协议草案、测试矩阵、DeepSeek 配置脚本
- 已实现：D0 身份/手动 SDP/设备密钥准入/TCP 回环桥探针、单测与双进程集成测试、D0 核验文档

## D0 检查点（2026-12-07）

- 时间 / 阶段 / commit：2026-12-07 / D0 PASS（本机） / 上游 `60df9b3`，本仓库 `11dc1ea` + `d611d95`
- 完成的代码与文档：
  - `upstream/xmcl` 固定上游源码（内层 `.git` 已移除，保留 LICENSE）
  - `tools/p2p-probe`：Ed25519 本地身份、Java 离线 UUID、`m1.` 手动 SDP token、`frees-auth` 双向设备密钥认证、Node TCP 回环桥、双进程 CLI
  - `docs/00-d0-verification.md`：上游、许可证、官方服务限制、探针设计、实测证据、依赖决策
  - `THIRD_PARTY_NOTICES.md`、`LICENSE`、根 `package.json` / `tsconfig.json` / `vitest.config.ts`
- 执行命令及真实结果：
  - `git ls-remote --symref https://github.com/Voxelum/x-minecraft-launcher.git HEAD` → `master 60df9b32...`
  - `cd upstream/xmcl && pnpm install` → EXIT 0（pnpm 11.10.0；ssh2 可选原生 crypto 绑定在 Node 26 构建失败，非致命）
  - `pnpm probe ...` 双进程（本机）→ 双方 EXIT 0；认证 `FreesHost`/`FreesGuest` 成功；TCP 36 字节往返一致；selected candidate `198.18.0.1` host/udp
  - `pnpm test` → 3 files / 9 tests passed（约 14s）
  - `pnpm exec tsc --noEmit` → EXIT 0
  - `cd upstream/xmcl && pnpm build:renderer` → EXIT 0；`verify-bundle: OK … 116 chunks`
  - `pnpm --prefix=xmcl-electron-app compile` → EXIT 0；`xmcl-electron-app/dist` 84M。首次在缺少 `xmcl-keystone-ui/dist` 时以 ENOENT 失败，先构建渲染进程后通过
  - `pnpm --prefix=xmcl-electron-app dev` → 首次下载 Electron 43.8.1 成功；配合 `pnpm --prefix=xmcl-keystone-ui dev`（Vite :3000）后启动成功：`Electron app started`、`Localhost server is listening on port 25555`、`App Window is ready to show!`；Vite 完成依赖优化并 reload，无渲染加载失败。唯一告警为缺失 `yggdrasil.json` 时回退默认值
  - GitHub Actions `CI` run `47681651332` → success（install + tsc + 9 tests，37s）
- 未通过测试 / 实机缺口：
  - 未在第二台真实电脑/跨运营商网络运行探针
  - 未验证 STUN 跨 NAT、TURN 中继、对称 NAT/CGNAT
  - 未启动真实 Minecraft 客户端/独立服务端（TCP 用回显服务代替）
  - 未完成 Windows x64 构建与 Mac 打包
- 阻塞与处理决定：
  - 官方 XMCL 信令/TURN 需 XMCL Web Account + DPoP，未授权 fork 使用；`xmcl-web-api` 无许可证 → 不接入、不复制
  - 首发连接路径 = 手动交换 SDP token（与上游 manual offer 同格式），可选合法 STUN；跨网可达性如实报告
- 下一项具体任务：
  1. 完成/复跑 `build:renderer` 与 `compile`，记录结果
  2. 创建私有 GitHub 仓库并推送当前分支
  3. 进入 D1：身份接入 XMCL runtime 数据目录，启动原版客户端与独立服务端，验证 offline/online 模式与 gameName/UUID 绑定

## D1 检查点（2026-12-07，部分验收）

- 时间 / 阶段 / commit：2026-12-07 / D1 ACTIVE（部分） / 待提交
- 完成的代码与文档：
  - `tools/game-gateway`：Minecraft 1.20.1 登录名绑定网关（handshake/login start 解析、上游连接前拒绝、状态透传、分片与超时）
  - `tools/game-gateway/src/headlessClient.ts`：协议级无头登录客户端
  - `tools/game-gateway/src/d1Check.ts` + CLI：启动真实官方 1.20.1 服务端、验证 UUID、直接冒名与网关拒绝
  - `docs/08-d1-identity-gateway.md`
- 执行命令及真实结果：
  - `pnpm exec vitest run tools/game-gateway/src/gateway.test.ts` → 4 passed
  - `pnpm d1:check --server-jar .local/d1/server/server.jar ...` → EXIT 0；身份 UUID `f86d889f-…` 与服务端签发完全一致；直接冒名被裸服务端接受；网关冒名被拒绝；服务端就绪 10.3s
  - `pnpm test` → 5 files / 14 tests passed（约 31s，含真实服务端用例）
  - `pnpm exec tsc --noEmit` → EXIT 0
- 未通过测试 / 实机缺口：
  - 未启动带 GUI 的完整 Java 客户端进入世界
  - `online-mode=true` 正版在线路径未测（无 Microsoft 账户）
  - 网关未接入 XMCL runtime/UI 与 D0 设备认证；仅协议 763
- 阻塞与处理决定：
  - 官方服务端 jar 不提交仓库，测试按 `FREES_MC_SERVER_JAR`/本地路径发现，缺失时 skip
  - 保留正版开关，不伪造令牌；离线模式不视为游戏授权
- 下一项具体任务：D2 房间 manifest + 邀请/授权 + 将认证结果传入网关；两真实网络端到端。

## D2 检查点（2026-12-07，核心逻辑）

- 时间 / 阶段 / commit：2026-12-07 / D2 ACTIVE（部分） / `53b1078`（含两轮安全审查修复）
- 完成的代码与文档：
  - `tools/rooms/src/room.ts`：房主签名 manifest、canonical JSON、修订链、邀请码、`authorizeJoin`、设备/邀请撤销
  - `tools/rooms/src/session.ts`：`authorizePeer` / `authorizeHost` / `assertLocalHost` / `authorizeLocalGuest`
  - `tools/rooms/src/serverProperties.ts`：规则 → `online-mode`/pvp/难度/模式/人数 + keepInventory Game Rule
  - D0 探针支持 `--manifest`/`--invite`，认证后执行房间授权并记录 `authorization`
  - D1 `d1Check` 从签名 manifest 读取期望 gameName，并用规则映射生成 `server.properties`
  - `docs/09-d2-room-authorization.md`
- 执行命令及真实结果：
  - `pnpm exec vitest run tools/rooms/src` → 3 files / 21 tests passed（含安全回归）
  - `pnpm exec vitest run tools/p2p-probe/src` → 4 files / 12 tests passed（含授权门禁）
  - `pnpm test` → 9 files / 38 tests passed（约 35s）
  - 安全审查修复：撤销列表 append-only；邀请绑定接收设备；设备撤销联动 `inviteId` 与 `reservedGameNames`；已固化邀请不可重复使用；删除成员自动视为撤销；邀请由受方在认证通道内证明；代理/桥在授权前挂起；主机在公告 LAN 前启动登录名网关
  - `pnpm d1:check ...` → EXIT 0；manifest 驱动网关通过真实服务端 UUID 与冒名拒绝；`server.properties` 按规则生成，启动后下发 Game Rule，查询到 `keepInventory=true`、`difficulty=Normal`
  - `pnpm exec tsc --noEmit` → EXIT 0
  - GitHub Actions run `47682969475` → success；安全修复后 run `47683427194` → success
- 未通过测试 / 实机缺口：
  - 无 UI；PVP/作弊权限未在游戏内实测；无两真实网络端到端；邀请单次使用/管理员代批/所有权转让未实现；未嵌入 XMCL runtime
- 阻塞与处理决定：
  - 无公共列表/发现接口，符合私密房间约束
  - 邀请为房主签名能力，默认 24h 过期；设备撤销优先于旧邀请
- 下一项具体任务：session 层组合 `frees-auth` + `authorizeJoin` + 网关；规则映射；最小房间 UI；双网络实测。

## D3-D5 核心批次（2026-12-07）

- `pack.ts`：目录扫描（排除存档/设置/光影/日志、拒绝 symlink）、SHA-256、side/redistribution、签名 manifest、packDigest、复用/更新/缺失/多余差异
- `world.ts`：停服内容寻址快照、签名、校验、列表、验证后 staging 原子恢复与回滚备份
- `host.ts`：单写租约、任期、写入权限、双签名移交证书、目标签名的下一任期租约、持久化
- runtime：`FreesCraftService.publishPack/diffPack/getPack`，只允许实例注册表中的路径
- UI：房间整合包 tab 可扫描本机实例、签名发布、显示文件与差异
- 测试：pack/world/host 共 12 个不变量用例；全量 54 tests
- runtime/UI：快照列表/创建（要求确认服务端已停止）/校验恢复；托管租约状态与显式初始登记
- 未完成：真实服务端停服联动、跨设备 P2P 传输、双签名移交 UI、崩溃恢复仲裁

## 下一步（D2 剩余）

1. 设备认证后校验 `roomId` + manifest/invite，把远端固定 gameName 交给网关；未授权/撤销即断开。
2. 房间规则映射 `server.properties`/Game Rules，签名发布后停服重启。
3. 最小 UI：创建房间、邀请码、加入、成员与撤销。
4. 两台真实网络设备（无额外 VPN）完整流程与失败诊断。

## 检查点模板

- 时间 / 阶段 / commit：
- 完成的代码与文档：
- 执行命令及真实结果：
- 未通过测试 / 实机缺口：
- 阻塞与处理决定：
- 下一项具体任务：
