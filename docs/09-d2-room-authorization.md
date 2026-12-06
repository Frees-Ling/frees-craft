# D2 私密房间授权（核心纵切）

- 日期：2026-12-07
- 状态：ACTIVE / 核心逻辑完成，传输与 UI 未接入
- 代码：`tools/rooms/src/room.ts`、`tools/rooms/src/room.test.ts`
- 关联：D1 网关已改为从签名 manifest 读取期望 gameName

## 1. 房间 manifest

`SignedRoomManifest` 为房主 Ed25519 签名的规范化 JSON，字段：

- `schemaVersion=1`、`roomId`（16 字节随机，32 hex，永久稳定）、`revision`、`previousHash`
- `ownerPublicKey`、`authMode`（`offline-private` / `official-online`）
- `packDigest`、`rules`（pvp / allowCheats / difficulty / gameMode / maxPlayers / keepInventory）
- `members[]`：deviceId、publicKey、gameName、offlineUuid、displayName、role、canHost、canBackup
- `revokedDeviceIds`、`revokedInviteIds`、`createdAt`、`updatedAt`
- `signature`

签名编码：`frees-room-manifest-v1\n` + 键排序的 canonical JSON（拒绝 NaN/Infinity、undefined）。`previousHash = SHA-256(上一修订的签名载荷)`；修订号严格递增，不依赖设备时钟。

校验：签名、owner 唯一且为第一个成员、deviceId/gameName（大小写不敏感）唯一、规则枚举/范围、哈希格式、packDigest。篡改任何已签名字段都会被拒绝。

## 2. 邀请凭据与撤销

- 邀请由房主签名，载荷含 `roomId`、`ownerPublicKey`、`inviteId`、32 字节随机 `secret`、角色、canHost/canBackup、创建/过期时间。
- 邀请码格式 `FR1.<base64url(JSON)>`，高熵且不包含私钥；可复制粘贴，不依赖信令服务。
- 默认 24 小时过期；可显式设为永不过期（`expiresAt: null`）。
- 房主在 manifest 的 `revokedInviteIds` 撤销单个邀请；`revokedDeviceIds` 撤销设备，旧邀请也无法复活该设备。
- **撤销只增不减**：`updateRoom` 将新撤销项与历史合并，任何一般更新都不能清空撤销列表（清除即授权绕过）。
- **设备撤销联动**：成员记录其准入邀请 `inviteId`；`revokeDevice` 同时撤销该邀请，并把旧 gameName 加入 `reservedGameNames`，阻止新密钥继承已撤销玩家的固定名字/UUID。
- **删除成员即撤销**：`updateRoom` 传入的成员表若缺少原成员，会自动把其 deviceId、准入邀请和 gameName 加入撤销/保留列表，避免“静默移除后再用旧邀请回来”。
- **邀请可绑定单一设备**：`createInvite({ invitee: { deviceId, publicKey } })` 把邀请签名绑定到接收者；其他设备使用会得到 `invite_recipient_mismatch`。未绑定的 bearer 邀请仍支持，但应短期有效。
- **邀请不可重复固化**：已被成员表引用的 `inviteId` 再次加入会得到 `invite_already_used`。
- `authorizeJoin`：
  - 设备在签名成员表中 → 授权；校验 publicKey/gameName 与成员记录一致。
  - 不在成员表 → 必须提供未过期、未撤销、同房间、房主签名的邀请；gameName 不得与其他成员冲突；返回 `provisional: true` 的成员记录，供房主在下一次修订中固化。
  - 已撤销设备一律拒绝。

## 3. 会话组合与规则映射

`tools/rooms/src/session.ts` 把 D0 设备认证结果与 D2 授权组合：

- `authorizePeer(manifest, auth, { inviteCode })`：主机侧校验认证绑定的 roomId 与 manifest 一致，再按成员表/邀请授权远端，返回 `expectedGameName`。邀请码必须来自认证结果 `auth.remoteInvite`（受方在 `frees-auth` JOIN 消息中发送），不得使用主机本地参数。
- `authorizeHost(manifest, auth)`：客机侧校验所选主机是成员、公钥/名字一致且 `canHost=true`。
- `assertLocalHost` / `authorizeLocalGuest`：连接建立前先检查本机资格，避免无谓建连。
- D0 探针已支持 `--manifest <file>`、`--invite <code>`：认证通过后双方执行上述检查，结果写入 `authorization.local/remote`。邀请码只在受方（客机）命令行传入，并通过已认证通道发送给主机。
- **数据路径门禁**：本地代理 `listen` 与桥 `connect` 在 `setAuthorized()` 前挂起；授权失败时连接关闭，不会创建监听或转发字节。授权成功后，主机启动 D1 登录名网关（`expectedGameName` 来自 manifest/认证结果），客机发送真实 1.20.1 login start，网关校验后才到回显上游。集成测试证明“设备认证 + 邀请证明 + 房间授权 + 登录名网关 + TCP 桥”在同一路径工作。

`tools/rooms/src/serverProperties.ts` 将签名规则映射到服务端：

- `authMode=official-online → online-mode=true`；`offline-private → false`
- pvp / difficulty / gamemode / max-players 合并进 `server.properties`，保留注释与无关键，拒绝换行注入
- `keepInventory` 输出为 Game Rule；`allowCheats` 不自动授予 OP（命令权限由 ops 明确管理）
- D1 真实服务端检查用该映射生成 `server.properties`，并在服务端就绪后通过控制台执行 `gamerule keepInventory <value>`，再查询确认
- 实测查询结果：`keepInventory=true`、`difficulty=Normal`（与签名规则一致）；若不下发 Game Rule，真实服务端保持默认 `false`，检查会失败

## 4. 已实测

```sh
pnpm exec vitest run tools/rooms/src
# 3 files / 21 tests passed
pnpm test
# 9 files / 38 tests passed（含 D0/D2 双端、授权门禁、D1 真实服务端）
```

覆盖：创建/验签、规则与成员篡改拒绝、修订链 previousHash、错误 owner、重复 deviceId/gameName、邀请角色/能力绑定、过期/篡改/跨房间/撤销邀请、已列成员免邀请、名字冲突、设备撤销后旧邀请失效、owner 不可被撤销；安全回归：撤销列表不可清空、邀请绑定接收设备、设备撤销联动邀请与名字保留、同一邀请不能固化第二个设备。

残余风险：未绑定设备的 bearer 邀请在**尚未固化进成员表**前仍可能被新密钥重放；应优先使用绑定邀请或极短有效期。传输层还应维护已兑换邀请的本地状态（D2 剩余项）。

D1 真实服务端检查已改为：

1. 房主身份创建并验证签名房间 manifest；
2. 网关的期望登录名取自 `manifest.members[0].gameName`；
3. 真实 1.20.1 服务端签发 UUID 与身份一致；冒名仍被网关拒绝；
4. 结果记录 `roomId/revision/authMode/manifestHash`。

## 5. 未完成（D2 验收缺口）

- 无 UI：房间创建/邀请/成员管理/撤销/规则编辑未实现。
- `server.properties` 与 Game Rules 已映射并在真实服务端启动时应用/查询；尚未在游戏内验证 PVP 战斗与作弊权限的实际效果。
- 无两台真实网络电脑的端到端测试；仍只有本机回环。
- 邀请单次使用、频率限制、房主离线时管理员审批、所有权双签名转让未实现。
- 网关与房间会话尚未嵌入 XMCL runtime；当前由探针/CLI 驱动。
- 公共大厅被明确排除：本模块没有任何房间发现/列表接口。

## 6. 下一步

1. 最小 UI：创建房间、生成邀请码、粘贴邀请加入、成员/撤销、规则编辑。
2. 规则写入后停服重启与 Game Rules 下发；真实游戏内 PVP/难度验证。
3. 两台真实网络设备（无额外 VPN）完成完整流程；失败时显示 ICE/不可达诊断。
4. 将 session/gateway 嵌入 XMCL runtime 与受限 IPC，替换 CLI 驱动。
