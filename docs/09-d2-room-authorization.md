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
- `authorizeJoin`：
  - 设备在签名成员表中 → 授权；校验 publicKey/gameName 与成员记录一致。
  - 不在成员表 → 必须提供未过期、未撤销、同房间、房主签名的邀请；gameName 不得与其他成员冲突；返回 `provisional: true` 的成员记录，供房主在下一次修订中固化。
  - 已撤销设备一律拒绝。

## 3. 已实测

```sh
pnpm exec vitest run tools/rooms/src/room.test.ts
# 8 passed
pnpm test
# 6 files / 22 tests passed（含 D0 双端、D1 真实服务端）
```

覆盖：创建/验签、规则与成员篡改拒绝、修订链 previousHash、错误 owner、重复 deviceId/gameName、邀请角色/能力绑定、过期/篡改/跨房间/撤销邀请、已列成员免邀请、名字冲突、设备撤销后旧邀请失效、owner 不可被撤销。

D1 真实服务端检查已改为：

1. 房主身份创建并验证签名房间 manifest；
2. 网关的期望登录名取自 `manifest.members[0].gameName`；
3. 真实 1.20.1 服务端签发 UUID 与身份一致；冒名仍被网关拒绝；
4. 结果记录 `roomId/revision/authMode/manifestHash`。

## 4. 未完成（D2 验收缺口）

- 邀请/成员表尚未绑定到 P2P 连接：D0 的 `frees-auth` 结果需要与 `authorizeJoin` 组合，连接只在双方 roomId、成员授权一致时建立。
- 无 UI：房间创建/邀请/成员管理/撤销/规则编辑未实现。
- 房间规则尚未写入 `server.properties` 与 Game Rules；PVP/难度/作弊的真实游戏内验证未做。
- 无两台真实网络电脑的端到端测试；仍只有本机回环。
- 邀请单次使用、频率限制、房主离线时管理员审批、所有权双签名转让未实现。
- 公共大厅被明确排除：本模块没有任何房间发现/列表接口。

## 5. 下一步

1. `session` 层：设备认证通过后校验 `roomId` + manifest/invite，把远端 gameName 交给网关；未授权/已撤销立即断开。
2. 房间规则 → `server.properties` 映射与签名发布；停服改规则后再启动。
3. 最小 UI：创建房间、生成邀请码、粘贴邀请加入、成员/撤销列表。
4. 两台真实网络设备（无额外 VPN）完成完整流程；失败时显示 ICE/不可达诊断。
