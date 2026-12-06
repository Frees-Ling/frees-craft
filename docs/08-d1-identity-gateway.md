# D1 身份与游戏登录名绑定（第一纵切）

- 日期：2026-12-07
- 状态：ACTIVE / 部分验收（离线真实服务端通过；完整 Java 客户端 GUI 与正版在线模式未实测）
- 关联：`tools/p2p-probe`（设备身份）、`tools/game-gateway`（登录名绑定）

## 1. 已实现

### 1.1 本地永久身份

- Ed25519 密钥对、`deviceId = SHA-256(SPKI DER)`、固定 gameName、离线 UUID。
- 离线 UUID 使用 Java `UUID.nameUUIDFromBytes("OfflinePlayer:"+name)`（MD5、版本 3、IETF variant）。
- 测试向量：`Notch → b50ad385-829d-3141-a216-7e7d7539ba7f`，`FreesExample → b9c3f243-f75b-3be3-be8f-2ecfbb97bf9f`。
- 重启后 deviceId/gameName/UUID/密钥保持不变；文件权限 0600；损坏或 UUID 被篡改时拒绝加载。

### 1.2 登录名绑定网关（`tools/game-gateway`）

问题：离线模式（`online-mode=false`）下，服务端只按客户端声明的名字计算 UUID，任何能连到服务端的人都能冒用房主名字。仅靠白名单/加密隧道不能证明“这个名字属于这台已鉴权设备”。

网关不变量：

1. 网关只监听回环地址（默认 `127.0.0.1`），不直接暴露公网。
2. 先解析客户端到服务端的 handshake（0x00）和 login start（0x00），拿到实际登录名。
3. 登录名必须与已鉴权设备绑定的固定 gameName **完全一致**；不一致时在连接上游服务端之前销毁连接。
4. 只有校验通过才建立到本机服务端的 TCP 连接，并把客户端原始字节（含 handshake/login）原样转发。
5. 状态查询（nextState=1）不含登录名，按只读路径透传；其他 nextState 拒绝。
6. 有超时与缓冲上限，分片到达也能正确解析；不记录密钥。

协议适配：Minecraft 1.20.1（协议 763）的 Login Start 为 `Name + Has UUID(bool)+optional UUID`；发送 `Has UUID=false`，服务端按名字派生离线 UUID。

## 2. 实测证据

### 2.1 单元测试

```sh
pnpm exec vitest run tools/game-gateway/src/gateway.test.ts
# 4 passed
```

覆盖：逐字节分片仍能解析、匹配名字原样转发、冒名时上游连接数为 0、状态查询透传、非法 nextState 拒绝。

### 2.2 真实原版服务端（本地）

服务端：Mojang 官方 1.20.1 `server.jar`，SHA-1 `84194a2f286ef7c14ed7ce0090dba59902951553`，`online-mode=false`，`network-compression-threshold=-1`，仅绑定 `127.0.0.1`。服务端 jar 不进入仓库（` .local/` 已忽略），测试通过 `FREES_MC_SERVER_JAR` 或默认路径发现。

```sh
pnpm d1:check --server-jar .local/d1/server/server.jar \
  --identity-dir .local/identity-a --work-dir .local/d1/runtime
```

结果（2026-12-07）：

- `identityGameName = FreesHost`
- `identityUuid = f86d889f-8f86-3ece-9e4e-da808e2f1c9c`
- `serverUuid = f86d889f-8f86-3ece-9e4e-da808e2f1c9c` → 服务端按实际登录名派生出的 UUID 与本地身份一致。
- `directImpersonationAccepted = true` → 裸离线服务端确实接受冒名 `FreesIntruder`，证明仅靠服务端配置不足。
- `gatewayImpersonationRejected = true` → 同一冒名经过网关被拒绝，且服务端未接受该登录。
- 服务端就绪约 10.3s，总耗时约 11.8s。

自动化：

```sh
pnpm test
# 5 files / 14 tests passed（含真实服务端用例；无 jar 时该用例自动 skip）
pnpm exec tsc --noEmit   # EXIT 0
```

### 2.3 与 D0 的关系

D0 探针证明：设备 Ed25519 双向认证 + TCP DataChannel 桥可工作。D1 网关证明：桥末端的游戏登录名可被绑定到设备身份。两者组合后，离线房间的路径是“设备密钥准入 → 登录名必须等于该设备固定名 → 才转发到本机服务端”。

## 3. 未完成 / 风险

- **完整 Java 客户端 GUI 未启动**：当前使用真实服务端 + 协议级无头登录客户端；尚未通过 XMCL 启动带渲染的官方客户端并手动进入世界。
- **正版在线模式未实测**：无可用 Microsoft 账户；`online-mode=true` 的加密握手路径未验证。保留开关，不伪造令牌。
- **网关尚未嵌入 XMCL runtime/UI**：当前是独立模块与 CLI；D2 将其接入房间成员授权与 P2P 隧道末端。
- **仅验证协议 763（1.20.1）**：其他版本 Login Start/Configuration 状态不同，需要版本适配层；不支持时应拒绝而非猜测。
- 网关只校验首个登录连接的名字；同一设备并发多连接、断线重连策略待 D2 与房间会话绑定。
- 本机拥有完全权限的恶意主机仍可绕过本地网关直接改服务端；可信主机模型不变。

## 4. 下一步（D2）

1. 将设备认证结果（deviceId、gameName、roomId、成员凭证）传给网关；网关的 expectedGameName 不再由 CLI 手填。
2. 房间 manifest、邀请码/成员授权、撤销；P2P 连接只在授权成员与 roomId 匹配时建立。
3. 房间规则（PVP/难度/作弊/人数）写入 server.properties，并由房主签名发布。
4. 两台真实网络设备端到端：启动器创建房间 → 邀请 → 加入 → 通过隧道进入原版服务端。
