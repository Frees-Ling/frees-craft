# 02 架构与模块边界

保留 XMCL 上游真实工作区、Vue/TypeScript/Electron 及核心包；先调查实际运行时接口，不预设目录一定存在。新增功能放独立模块，UI 通过受限 IPC 调用主进程服务。不要为此引入独立常驻后端。客户端与本机服务端是不同进程；仅授权主机运行 JVM 服务端；其他节点为客户端与备份端。

| 逻辑模块 | 责任 |
|---|---|
| identity | 本地密钥、固定游戏名/UUID、设备身份、签名校验 |
| rooms | 房主签名规则、成员授权、邀请、撤销、房间状态 |
| transport | WebRTC/合法信令适配器、认证握手、游戏 TCP 代理、文件通道 |
| packs | 导入/导出、不可变 manifest、差异计划、缓存、事务性安装 |
| server-runtime | Java/loader 服务端安装、进程、日志、控制台、保存、停止 |
| world-store | 一致快照、内容寻址、历史、恢复、配额 |
| host-coordination | 任期、仲裁、交接、最新提交判定、禁止双主 |
| ui | 房间列表/创建、进度、设置、诊断、备份与规则管理 |

依赖方向：UI→应用服务→领域接口；网络和文件系统为适配器。协议与数据模型共享类型，不允许 renderer 直接操作密钥或任意执行命令。SQLite 或上游既有 DB 为候选，先复用；二进制内容独立存储。

## 数据模型
- LocalIdentity: deviceId, publicKey, privateKeyRef, gameName（固定且唯一）, displayName, offlineUuid, optional officialUuid；本地私钥安全存储。不要从硬件指纹/昵称生成密钥。
- RoomManifest: schemaVersion, roomId, ownerPublicKey, revision, previousHash, members, authMode, gameRules, packDigest, hostPolicy, signature；成员含 role/canHost/canBackup、固定 gameName 与 key fingerprint。
- PackManifest: schemaVersion, roomId, revision, parentDigest, source, mcVersion, loader, java, file entries（path/hash/bytes/side/required/sources/redistribution），signature。
- WorldSnapshot: roomId, term, sequence, parentDigest, packDigest, roomRevision, contentRoot, createdAt, hostSignature, commitProof。内容对象以哈希定位，不在数据库中存整个存档。
- HostState: currentTerm, votedFor/lease holder, durable committed snapshot, membership epoch, handoff state. 关键状态持久化后才能响应；版本化迁移。签名使用规范化编码和域分隔，协议版本独立于产品版本。

## 协议草案
连接握手 HELLO / CHALLENGE / PROOF（随机挑战，双方身份与房间绑定、防重放）；ROOM_MANIFEST / MEMBER_PROOF；PACK_OFFER / WANT / CHUNK / VERIFIED；HOST_STATUS / REQUEST_VOTE / VOTE / TERM_CERT / HANDOFF；SNAPSHOT_OFFER / WANT / CHUNK / DURABLE_ACK / COMMIT_CERT；GAME_STREAM。限长、限速、断点续传、取消、错误码、超时，游戏通道优先于文件传输；敏感数据不得写日志。真实编码与消息状态机由实现阶段确定并记录。

## 交付兼容性
Windows x64 与 macOS ARM64 首发；Linux x64、macOS x64、Linux ARM64 后续验证。Java/原生库/服务端按架构选择。不能复制 Windows 原生依赖到 Mac；按实例实测启动、连接和存档恢复。候选持久化目录为 OS app data 下 room/instance/cache/worlds/identity，密钥置 OS keychain 或受限存储，路径由上游实际约定确定。
