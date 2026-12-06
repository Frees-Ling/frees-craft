# Frees Craft V1.1 · UI 设计与实现规范

目标：像一个专业、克制的中文桌面工具，而不是营销网站或公共游戏平台。浅色首发，蓝白灰为主，轻量矢量插画；保留 XMCL 的原有游戏管理能力。此设计不要求更换组件库或重写上游 UI。`ui/preview.html` 可直接在浏览器打开（与 assets 同目录），所有数据都是模拟数据，不是可运行启动器。

## 1. 设计 Tokens

| Token | 值 | 用途 |
|---|---|---|
| canvas | #F4F6FA | 工作区背景 |
| panel | #FFFFFF | 侧栏、卡片、弹窗 |
| text | #18263B | 主文字 |
| muted | #66758B | 辅助文字 |
| border | #E3E9F1 | 边框 |
| primary | #3569DC | 主操作及选中态 |
| primary-soft | #EAF1FF | 选中背景 |
| success | #197D62 | 已真实确认/已同步 |
| warning | #A56A19 | 待验证/风险 |
| danger | #B44848 | 失败/危险操作 |

字号：页面 28、区块 18、卡片 15、正文 14、辅助 12–13 px；使用系统中文字体，不引入外部字体；8px 为基础节奏，常用间距 8/12/16/24/32。卡片圆角 12，按钮 8，弹窗 16。避免高饱和渐变、夸张动效、过多阴影与无意义徽章。默认窗口建议 1280×850，最低 960×640；窄窗口卡片改为单列、长表格可滚动。尊重系统 reduce-motion；Electron 使用上游窗口控制和平台原生标题栏行为，避免遮挡 macOS traffic lights。

## 2. 结构与路由（概念名，按真实上游适配）

左栏：我的世界（首屏）、游戏实例、整合包、同步与备份、网络诊断、设置；底部固定本机身份。仅显示本机已有/受邀房间。没有公共大厅和公开搜索。房间详情内页：概览、成员与邀请、游戏规则、整合包、存档与托管。游戏实例保留 XMCL 原有安装/Java/资源能力。

| 页面 | 实际功能与数据 |
|---|---|
| 我的世界 | local room registry、已授权世界、当前主机、在线人数、最新已知版本、同步确认状态。首屏主操作创建世界/接受邀请，世界卡片进入/唤醒与管理。空态使用 empty-world.svg；未发现主机显示未知，不得把未知当休眠。 |
| 创建世界 | 名称、实例来源、正版/私人离线必选、PVP/作弊/人数/难度/模式/托管与备份资格；生成本地草稿→验证依赖→签名发布。 |
| 接受邀请 | 输入 FR1 等凭据、校验房主公钥/有效期/房间、连接协商（有合法信令时自动，手动 SDP fallback）、确认授权后才入列。邀请码不是网络地址。 |
| 房间详情概览 | 当前签名修订、房主、托管者、授权人数、实际连接状态、整合包摘要和权威快照确认。 |
| 成员与邀请 | 生成/撤销/到期/角色权限/canHost/canBackup；清楚标注已签名成员与临时授权；离线传播状态。 |
| 游戏规则 | 草稿编辑→差异→房主签名发布→应用/待重启；认证模式改变提示 UUID 风险；非房主只读。 |
| 整合包 | 基础来源、版本、文件清单、scope、添加/移除/更新、草稿差异、检查与发布、标准导出、历史。非房主只读或同步，不可发布。 |
| 同步与备份 | 快照链、packDigest、当前任期、校验/确认/可用副本、传输进度和错误、暂停/取消、回滚授权；不得展示未确认副本为最新。 |
| 网络诊断 | host/srflx/relay、UDP/TCP、实际延迟、认证结果、连接错误、手动 SDP offer/answer 操作、合法第三方网络服务状态。默认隐藏 token 和敏感候选地址，复制需主动操作。 |
| 设置 | 本地身份只读标识、显示昵称修改、游戏/Java/内存、存储位置、诊断日志与隐私；私钥不展示，不提供账户跨设备同步。 |

## 3. 加入世界的真实状态机

`idle → validatingIdentity → validatingRoom → discoveringHost / awaitingManualSignal → authenticatingPeer → resolvingPack → syncingPack → verifyingPack → joiningHost / acquiringHostAuthority → launchingGame → inGame`。

任何步骤可以进入 `blocked / failed / cancelled`，每个失败应给出中文原因、重试或返回入口。同步阶段显示真实缺少/更新/移除项、已复用字节、待下载字节、速度、进度，不知道总量时显示不确定进度，禁止虚构 ETA。先验证远端身份/房间，再接受清单和文件；文件校验、游戏版本兼容和托管权验证通过后方可启动。旧快照或无法确认排他权时按钮为“检查恢复条件”，不能直接“进入世界”。

## 4. 组件拆分建议

- AppShell / Sidebar / IdentityFooter / StatusChip / PageHeader / EmptyState
- WorldCard / CreateRoomDialog / InviteDialog / RoomDetail / MemberTable / RulesEditor
- PackManifestTable / PackDiffDialog / PublishDialog / SyncProgress
- SnapshotTimeline / HostStatus / HandoffDialog / RecoveryBlockedDialog
- NetworkDiagnostic / ManualSignalDialog / ErrorNotice / ConfirmDialog
- AppIcon：使用本包 SVG sprite 或 Vite 静态导入，图标 16–24px，stroke=currentColor。logo.svg 使用 40px；封面可裁切 mountain-world、forest-world。预览中全部线性图标均来自 assets/icons。不要让 renderer 执行外部 SVG、shell 或持有密钥。使用安全 IPC 和真实服务返回状态。

## 5. 状态与权限

成功、运行中、已确认用绿色及文字；未知/休眠用灰色及文字；待确认、待重启、旧副本用琥珀色及文字；失败/撤销用红色及文字。不能只靠颜色表达。破坏性操作（删除/回滚/撤销/切换认证）确认明确目标及影响。房主操作只在服务端权限确认后可用，隐藏按钮不是鉴权。房间离线或规则修订未同步必须准确标记。长任务显示取消/重试和实际错误；敏感信息脱敏。键盘可达、焦点清晰，弹窗焦点管理、Esc 关闭、按钮 aria-label，所有输入有标签，支持高 DPI。

## 6. 验收与范围

本设计包包含静态原型及可编辑 SVG；原型可点击导航、房间详情、创建/邀请和模拟加入流程，但不实现真实游戏连接、真实文件读取、持久化或账号操作。生产版本必须去除示例房间、模拟统计与 demo toast。新增 UI 优先用原型布局和视觉 token，不强制像素级复制或大规模重构上游。暗色主题暂作为后续优化，若上游已有暗色则应确保新增组件适配其变量；不得阻塞首发功能。所有生产页面均以真实 runtime 状态为准。
