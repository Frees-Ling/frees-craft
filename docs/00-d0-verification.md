# D0 上游与网络可行性核验记录

- 日期：2026-12-07
- 状态：PASS（本机 D0 证据齐全；跨公网双机、TURN 与真实 Minecraft 联机明确标注为待实测）
- 环境：macOS 27.3.0 / Apple M4 arm64 / 16 GiB / Node v26.10.0
- 仓库：本目录为新建 Git 仓库，工程包文档保留在根目录；上游以源码树形式固定在 `upstream/xmcl`。

## 1. 上游固定

| 项目 | 值 |
|---|---|
| 仓库 | https://github.com/Voxelum/x-minecraft-launcher |
| 分支 | `master` |
| 固定 commit | `60df9b32e7197a94ac3c3ed3915da2e66bed8c05`（2026-12-06 18:03:19 +0800） |
| 版本 | `0.75.0` |
| 许可证 | MIT（Copyright (c) 2023 ci010） |
| 包管理器 | `pnpm@11.10.0`（`packageManager` 字段） |
| Node 要求 | `>=22.16.0` |
| 工作区 | `packages/**`、`xmcl-runtime-api`、`xmcl-runtime`、`xmcl-electron-app`、`xmcl-keystone-ui`、`xmcl-client-vue`、`deskgap-app` |

集成方式：浅克隆到 `upstream/xmcl`，核验 commit 后删除内层 `.git`，将源码作为受 MIT 约束的 vendored 源码纳入本仓库；不在根目录合并上游历史，避免 Docs 与上游历史冲突。上游版权文件 `upstream/xmcl/LICENSE` 保留。升级上游时必须整体替换并更新本节 commit 与 `upstream/XMCL_COMMIT`，不得局部覆盖后仍声称同一版本。

## 2. 构建与安装证据

```sh
# 固定上游
git ls-remote --symref https://github.com/Voxelum/x-minecraft-launcher.git HEAD
# ref: refs/heads/master HEAD
# 60df9b32e7197a94ac3c3ed3915da2e66bed8c05 HEAD

cd upstream/xmcl
pnpm install
# EXIT:0；pnpm 自动使用 v11.10.0
# 已知非致命告警：ssh2@1.16.0 的可选 crypto 原生绑定在 Node v26 上 node-gyp 失败，
# 包自身输出 "Failed to build optional crypto binding" 后继续完成安装。
```

构建：

```sh
cd upstream/xmcl
pnpm build:renderer   # 先构建 xmcl-keystone-ui/dist
pnpm --prefix=xmcl-electron-app compile
```

实测结果：

- `pnpm build:renderer` → EXIT 0，`verify-bundle: OK — 0 init helpers … across 116 chunks`。
- `pnpm --prefix=xmcl-electron-app compile` → EXIT 0，`xmcl-electron-app/dist` 约 84 MB（含 `node_datachannel.node`、`keytar.node`、UI 资源）。
- 若缺少渲染进程 `dist`，`compile` 会以 ENOENT 失败；必须先执行 `build:renderer`。
- `pnpm --prefix=xmcl-electron-app dev` 首次启动下载 Electron 43.8.1 成功；同时运行 `pnpm --prefix=xmcl-keystone-ui dev`（Vite :3000）后，上游窗口实际启动：主进程 `Electron app started`、本地 HTTP 服务 25555、`App Window is ready to show!`，Vite 完成依赖优化并 reload，无渲染加载失败。
- GitHub Actions CI（`pnpm install --frozen-lockfile` + `tsc --noEmit` + `pnpm test`）run `47681651332` 通过。根 `tsconfig` 使用 `types/xmcl-runtime-api.ts` 窄类型 shim，避免 CI 需要安装整个上游 workspace；上游类型仍以其自身 `pnpm check` 为准。

## 3. P2P 代码与官方服务核验

上游实际存在的可复用模块：

- `packages/multiplayer-core`：手动 SDP `TransferDescription`（`m1.` gzip+base64 token）、metadata/files/minecraft 三种 DataChannel、TCP 代理桥接（channel label 为远端端口）、心跳与连接诊断。
- `packages/wrtc-multiplayer`：以 `node-datachannel@0.32.3` 提供主进程 `RTCPeerConnection`，固定 UDP mux 端口。
- `xmcl-electron-app/main/mainMultiplayerAdapters.ts`：Node `net` 的 `LocalNetwork` 与共享文件适配器。
- `xmcl-keystone-ui` 的 `MultiplayerDialogInitiate.vue`：已有“生成本地 token / 粘贴远端 token”的手动连接界面。

官方联机服务结论：

- 信令 `signaling.xmcl.app`（Cloudflare Workers/Durable Objects）与 TURN 凭据由 XMCL Web Account 独立鉴权；自 v0.66.1 起托管/加入 P2P 房间必须登录，并使用 DPoP 设备签名。
- 官方博客明确说明后端开源可审计，但**未声明**第三方 fork 可以使用官方生产信令/TURN；不得假定可用。
- `Voxelum/xmcl-web-api` 在 GitHub API 中 `license: null`（无许可证），因此只作协议研究参考，**不复制其代码**，也不部署自建 Worker（违反零常驻自建服务约束）。

因此 Frees Craft 的首发连接路径确定为：**手动交换 SDP/ICE token 的直连兜底**，与上游 `multiplayer-core` 的手动 offer/answer 完全同格式；可选第三方合法 STUN，不使用任何官方账户或未授权服务。是否接入经过许可的公共信令/中继是后续决策，不能作为 D2 的前提。

## 4. 探针实现（`tools/p2p-probe`）

实现内容：

1. **本地永久身份**：Ed25519 密钥对持久化到用户目录（探针使用 `.local/identity-*`，文件权限 0600）；`deviceId = SHA-256(SPKI DER)`；固定 gameName（`^[A-Za-z0-9_]{1,16}$`）；离线 UUID 使用 Java `UUID.nameUUIDFromBytes("OfflinePlayer:"+name)` 的 MD5 版本 3 算法。已用 `Notch`、`FreesExample` 向量验证。
2. **手动 SDP 交换**：发起方生成 upstream `m1.` token，受方生成 answer token；探针用交换目录模拟用户复制粘贴，不经过任何信令服务。
3. **设备密钥准入**：在 `frees-auth` DataChannel 上执行 HELLO → CHALLENGE → PROOF → OK → JOIN；双方 Ed25519 签名绑定 `roomId`、双方 deviceId 与双 nonce，证明设备私钥持有。JOIN 中的邀请码由**受方在已认证通道内发送**，主机绝不用本地参数代替；认证完成前不建立本地代理/桥连接（授权门禁）。注意：gameName 与 key 的正式绑定属于房间 manifest（D2）。
4. **TCP 回环桥 + 登录名网关**：复用 upstream `TogetherPeer` 的 `lan` 公告与 `minecraft` DataChannel；受方在授权后监听本地端口，发送真实的 Minecraft 1.20.1 login start；发起方授权后启动 D1 登录名网关，桥接到本机回显服务，网关校验实际登录名后再转发。实测登录字节原样往返，错误名字在网关处被拒绝（单测）。

复现命令：

```sh
pnpm install
pnpm probe identity --identity-dir .local/identity-a --name FreesHost
pnpm probe identity --identity-dir .local/identity-b --name FreesGuest

# 终端 1
pnpm probe answer --exchange .local/probe-exchange --identity-dir .local/identity-b \
  --local-test --ice-port 35566 --timeout 60000

# 终端 2
pnpm probe offer --exchange .local/probe-exchange --identity-dir .local/identity-a \
  --local-test --ice-port 35565 --timeout 60000
```

实测结果（2026-12-07，本机双进程）：

- 双方 `authenticated: true`，互认 `FreesHost` / `FreesGuest` 与对应 deviceId。
- `probe.roundtrip_ok`；host 侧 `bridge_started`、`channel_open`、`bridge_first_data` 均出现；受方发送的登录尝试经主机登录名网关校验后回显。
- 受方 `selectedCandidate`: local `198.18.0.1:35566` / remote `198.18.0.1:35565`，均为 `host`/`udp`（本机回环场景）。
- 两端均退出码 0，耗时约 12–15 秒（含 ICE 建连与认证）。

自动化测试：

```sh
pnpm test
# pnpm exec vitest run tools/p2p-probe/src
# Test Files 4 passed (4), Tests 12 passed (12)
pnpm exec tsc --noEmit
# EXIT:0
```

测试覆盖：离线 UUID 向量、身份持久化/权限/损坏检测、签名与篡改拒绝、双端认证成功与房间绑定拒绝、二进制消息拒绝、真实双进程手动 SDP + TCP 回环集成测试。

## 5. 未验证项与阻塞

- **跨公网双机**：本机未具备第二台真实网络设备；host 候选在本机测试中有效，但不能替代跨 NAT/运营商网络验证。D0 标记为“本机通过、跨网待实测”。
- **STUN/TURN**：探针默认不配置 STUN；可用 `--stun` 传入合法 STUN，但未验证对称 NAT/CGNAT 场景。TURN 需要授权凭据，当前无。
- **真实 Minecraft**：尚未执行 Java 客户端/独立服务端；TCP 桥用回显服务验证。D1 接入。
- **上游完整打包**：`compile` 成功与否见 PROGRESS；完整 Electron 安装包与签名未在 D0 要求内。

## 6. 依赖决策记录（D0）

| 依赖 | 使用方式 | 版本/commit | 许可证 | 结论 |
|---|---|---|---|---|
| XMCL | vendored 源码 `upstream/xmcl` | `60df9b3` | MIT | 采用；保留 LICENSE |
| `@xmcl/multiplayer-core` | 直接复用源码（peer/codec/localNetwork 类型） | 同上 | MIT | 采用 |
| `@xmcl/wrtc-multiplayer` | 参考其 node-datachannel 适配方式 | 同上 | MIT | 探针内实现等价 provider |
| `node-datachannel` | npm 依赖 | `0.32.3` | MPL-2.0 | 采用；不修改其文件 |
| `Voxelum/xmcl-web-api` | 协议研究 | — | 无许可证 | 不复制、不部署 |
| 官方 XMCL 信令/TURN | 未接入 | — | 服务条款 | 不假设 fork 可用 |
| Google STUN | 可选 `--stun` | — | 第三方服务 | 仅测试候选，未作为 SLA |

## 7. 下一步

1. 等待渲染进程构建结果，完成上游 `compile` 证据（见 PROGRESS）。
2. D1：把探针身份接入 XMCL runtime 数据目录；启动原版客户端与独立服务端；实现 `online-mode=false/true` 验证与登录名/UUID 绑定。
3. D2：在 manual token 之上实现房间 manifest、邀请凭据与成员授权；真实双机跨网测试。
