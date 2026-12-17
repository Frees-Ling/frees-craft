# PROGRESS — 唯一当前恢复点

- 项目状态：ACTIVE
- 当前规范：V1.8.4（最终实际可玩修复；延续 V1.8.3）
- 软件版本：`0.1.0-alpha.17`（VERSION 权威；候选，未发布）
- 时间：2026-12-17，Asia/Shanghai
- 仓库：https://github.com/Frees-Ling/frees-craft，PUBLIC，fix/launcher-reliability-20261217
- 已公开版本：alpha.12、alpha.13、alpha.14、alpha.15、alpha.16

## 2026-12-17 备份、Java 与下载 — ACTIVE / PARTIAL

Mac 外置盘恢复后，从干净的 `eed0582` 工作区进入本轮：

- `2e44ea9`：已选实例元数据、存档扫描或实际压缩读取失败会中止备份；设置、收藏、主题只接受明确缺失，不吞非正常 I/O 错误。失败不发布新档或用失败档轮换旧档。临时目录与文件删除夹具验证过，不涉及用户世界。
- `0231d34`、`1cacded`：自动 Java 使用前重新探测，陈旧候选先择备、再扫描/安装；显式选择不替换。Java 管理忽略迟到的用量快照，实例消失后不向已失效范围写设置。
- `82a9fd5`：重试按逻辑文件记一次进度；回环坏镜像后成功的两份文件只计 10 字节。`0231d34` 另加更新下载 60 秒无进展时限：持续有字节不受影响，旧完整文件保留，可重试。
- Mac 本地根检查 **94** 例，桌面统一回归 **711** 例（合计 **805** 例、109 文件）。五组类型检查、生产主进程及渲染构建和 39 分块检查通过。共享 CI 门槛新增四个既有或新增的集成测试文件；本轮是本地运行，未触发 GitHub CI。
- 基于 `2e44ea9` 的 Mac ARM64 未发布候选在 `upstream/xmcl/xmcl-electron-app/build/output/candidate-2e44ea9/`。旧候选未覆盖，前一候选两份哈希复核通过。DMG 的 `hdiutil verify`、ZIP 的 `unzip -tq`、SHA-256 对照及 ARM64 架构检查通过。实际 ASAR 在隔离 Electron 中以模拟 Java 与实例删除通知验证乱序与范围失效，退出码 0。未测试真实 Minecraft、Windows 原生安装或 macOS 签名/公证升级。

| 候选文件 | 字节 | SHA-256 |
|---|---:|---|
| `frees-craft-0.1.0-alpha.17-arm64.dmg` | 127474989 | `b0203aadad2525517f9a20ef435f5416b71513048a4e160b7d7fea0a247a9584` |
| `frees-craft-0.1.0-alpha.17-darwin-arm64.zip` | 127529409 | `e271de35d21c37388744649652cbf50b4d741ab24d28c87c47595b3c670ad784` |

## 2026-12-17 持续迭代 — ACTIVE / PARTIAL

从 `6094e86` 开始，六位参与者分工并交叉验收；[迭代与验收流程](docs/16-iteration-loop.md) 保留复现、回归、修复和收尾规范。

- `3513d34`：启动钩子收到 stdin EOF，不记录命令或输出；同一更新文件只保持一个在途任务，失败可重试；详情页旧日志请求不能覆盖当前日志，删实例时确认框保持到 RPC 完成。
- `2bb4092`：下载和生产 Node 安装流程写到同目录暂存文件；内容验证后才发布，镜像返回错误或取消保留原目标。自定义安装 runtime 可提供 `commitDownload`。
- `d6918a3`：世界快照独立暂存、验证会话/授权/任期与历史后发布；异常时不删除已被本地观察记录引用的有效快照。禁止将此称为跨文件掉电原子事务。启动钩子 120 秒未退出即报告失败且不启动游戏，同实例仍阻止重试直到直接 shell 退出；不会杀未受管控的进程，也无法追踪脱离 shell 的后代。
- 根目录 `tsc --noEmit` 与 Vitest 21 文件 94 例通过；桌面 `test:frees` 84 文件 683 例通过。运行时 API、runtime、Electron、preload 与 UI 类型检查通过；生产渲染 39 chunks、0 孤立，Electron 主进程构建通过。
- 隔离应用中验证延迟读旧日志后仍显示新实例日志；真实删除临时实例并人为延迟 RPC 返回，确认框保持至成功，不涉及真实存档。两份原生候选各保留在自己目录，见下节。
- 下一步优先用授权测试账户实启动原版/Fabric、两台设备复核房间与大包，再做原生分发升级验收。当前未发布、未合并 main。

### Mac ARM64 候选刷新（源码 `5f600d7`）

同一 alpha.17 版本号的未发布候选，按源码 SHA 分目录。本轮文件在 `upstream/xmcl/xmcl-electron-app/build/output/candidate-5f600d7/`，旧包及 SHA-256 均校验不变。正常 Electron 构建流程仅覆盖临时构建入口的输出路径，源码未改；Electron 43.8.1 ARM64 原生打包成功，无开发者签名或公证。未上传制品。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `frees-craft-0.1.0-alpha.17-arm64.dmg` | 127478711 | `0683efc8245a677c035ceb222264db13843059de406f8b714ec39861e9476c59` |
| `frees-craft-0.1.0-alpha.17-darwin-arm64.zip` | 127528459 | `9747762254b4f82acbd738da4f498f47c382af4cb0666cbbe2396828325fc8d9` |

重新读取产物校验：DMG `hdiutil verify`、ZIP `unzip -tq`、两份 SHA-256 与构建输出一致；应用主程序确认 Mach-O arm64。实际包内 ASAR 在新隔离 Electron 配置运行，9 个界面检查点以及日志切换、临时实例删除检查通过，退出码 0。取消与日志使用合成 IPC，不计作真实游戏、真实账号或 Finder / Gatekeeper 验收。

## alpha.17 主流程集成 — ACTIVE / PARTIAL

基线 `81db23c`。按顺序：下载及安装 `c425031`、更新校验和本地服务 `d236a1b`、实例保护 `3f83708`、资源隔离 `9ee5698`、启动与跨模块集成 `cb3db0c`。旧里程碑验收记录保留，不代替新版验收。详细范围见 [功能矩阵](docs/FEATURE-MATRIX.md) 与 [对照检查](docs/15-pcl2-acceptance.md)。

- 本机 Mac ARM64：根目录 `tsc --noEmit`、`vitest run` 21 文件 94 例通过；在 upstream/xmcl 用已安装的 Vitest 执行 `test:frees` 的完整参数，82 文件 663 例通过。合计 757 例，不重复计入分组回归。Node 26 提示 localStorage 实验性警告。
- 桌面 API、runtime、Electron 主进程与 preload 分别执行 `tsc --noEmit`，UI `vue-tsc --noEmit` 通过。UI `vite build --emptyOutDir`、`node scripts/verify-bundle.mjs`、根工具 check-renderer-globals 通过，39 chunks，0 孤立引用；Electron `BUILD_TARGET=none tsx build.ts` 成功。后续本地候选包见下节。
- 隔离 Electron 双中文实例运行：9 个 DOM 检查点通过，覆盖首页、安装筛选、实例、下载中心、资源切换、模组与宽屏等。启动等待在 IPC 侧模拟，真实点击跨页取消并检查请求 ID 和等待状态；不等同于实际启动游戏。隐藏窗口截图不稳定，不算视觉验收。之后去除全局房间 PID 误显示、关闭旧 XMCL 后台检查，重新编译通过。
- 下一步：真实账号与 JVM、Windows 原生安装、macOS 签名和升级、跨设备房间及真实大包尚未验收。无 Release、无 tag。核对发布签名和平台 ABI 后再考虑发布。

### alpha.17 本地 Mac ARM64 原生候选包

源码提交 `f08be97`。正式构建首次卡在严格 pnpm 布局中 MSAL broker 从错误的依赖包定位；已改为从 runtime 解析 broker、再由 broker 解析其 runtime 依赖，不改变认证逻辑。Electron 类型检查、原生重编、生产打包（Electron 43.8.1）、校验通过。构建命令：在 `upstream/xmcl/xmcl-electron-app` 运行 `CSC_IDENTITY_AUTO_DISCOVERY=false BUILD_ARCH=arm64 BUILD_TARGET=mac NODE_ENV=production node_modules/.bin/tsx build.ts`。

产物在本地 checkout 的 `upstream/xmcl/xmcl-electron-app/build/output/`，未上传：

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `frees-craft-0.1.0-alpha.17-arm64.dmg` | 127481244 | `74c13028e77bd73f8acc04a5749be86bdc8c10631df2529ac24e82d6f494449a` |
| `frees-craft-0.1.0-alpha.17-darwin-arm64.zip` | 127525961 | `62c29338ed75131c23b30e324f0d9cb838db75a21200580ad077c66857849078` |

DMG `hdiutil verify`、ZIP `unzip -tq` 成功；应用主二进制 Mach-O ARM64、版本 0.1.0-alpha.17。主二进制为 linker ad-hoc 签名（无开发者签名、公证或 Gatekeeper 验收）。从实际打包后的 ASAR 用 Electron 开隔离配置，9 点 UI 回归与模拟 IPC 取消通过。这不是 Finder 安装或实际 Minecraft 进程验收。没有专用授权测试账户，未复用用户账号、游戏缓存或存档；Windows 仅有发布工作流的原生 runner，未触发发布。未打 tag、未合并 main。

## alpha.16 P0 状态

### P0-1 侧边栏折叠 — VERIFIED

- 根因：`.ui-shell.collapsed` 只改 64px 宽，隐藏文字规则只在 `max-width:760px`。
- 修复：手动折叠与窄屏共用同一套隐藏/居中规则；隐藏品牌、分组、导航文字、账户文字和版本；图标保留并居中；头部改为纵向居中，展开按钮保留。
- 修正 `.ui-nav-item > span` 误伤 `FcIcon` 的问题（改为 `span:not(.fc-icon)`）。
- 真实 Electron 验证：1200px 窗口、1470×923 全屏、700px 视口；折叠 64px 无文字、图标/按钮居中、无横向溢出；展开恢复 212px 与完整文字；折叠状态持久化。

### P0-2 本机双客户端代理端口 — VERIFIED（同机）；跨公网未验证

- 根因：guest 代理绑定 host 广告的网关端口；同机时该端口已被 host 网关占用。
- 修复：`TogetherPeer` 代理改为 `listen(0, true)`（系统动态分配 + 仅 127.0.0.1）；生产 LocalNetwork 返回内核实际端口；DataChannel 仍用远端原始端口标识。
- 真实验证：Fabric 服务端 `127.0.0.1:60944`；房主网关 60967/60968；游客动态代理 60969，端口互不冲突。房主与 `Frees_5d22` 均真实 `joined the game`。
- 双机/公网验收仍需第二台设备；不得把同机结果等同于跨公网。

### P0-3 用户真实整合包 — BLOCKED（缺少路径）

- 本轮未收到用户真实大型整合包路径；Downloads 仅有此前的小型 Fabric 测试包。
- 已用该测试包完成导入、识别、Fabric 0.16.14、Java、同步、服务端与进入世界，但不能替代用户真实包验收。
- 需要用户明确路径及独立副本后继续；不得修改原始包/存档。

### P0-4 真实升级 — 未执行（用户要求停止测试，直接发布）

- 已下载公开 alpha.15 darwin-arm64 安装包并解压为独立测试应用。
- 用户在本轮要求“不要测试了，直接全部发布收尾”，因此未执行 alpha.15→alpha.16 的客户端升级动作；不得标记 VERIFIED。
- 后续可从该独立 alpha.15 应用继续：检查更新、下载、验签/SHA-256、手动确认安装并核对数据。

### P0-5 最终发行 — VERIFIED

- alpha.16 已由提交 `d469ab8` 触发自动 Release 并公开（2026-12-07T16:29:50Z）：8 个平台产物 + SHA256SUMS + update-manifest.json/.sig。
- 匿名下载清单验签通过：`update manifest OK: 0.1.0-alpha.16 (8 assets)`；darwin arm64/x64、win x64、linux x64/arm64 五个关键产物匿名 HEAD 均 200。
- 全程零服务器运维；未复用/覆盖 alpha.12–alpha.15。

## 本批新增修复（alpha.16）

- 房间整合包排除 `instance.json`（XMCL 会改写 path/playtime/lastAccessDate）；旧签名清单中的该条目在 diff 中忽略，避免永久 `pack_not_ready` 和覆盖对端本地路径。
- 游客本地没有 pack 清单时，从已认证主机获取 owner 签名清单，校验 roomId/owner/packDigest 后持久化（`adoptPackManifest`），再创建/安装房间实例并同步。
- 游客没有预选实例时也允许进入世界（由 `prepareRoomClient` 自动创建）。
- 测试：packTransaction 旧清单兼容、store 游客清单采纳/拒绝篡改、peer 动态端口、生产 LocalNetwork 动态端口；根测试 21 文件/94 用例通过，p2p 探针通过。
- 自动安全评审指出的 `adoptPackManifest` revision 文件名问题不成立：`verifyPack` → `validatePackPayload` 已强制 `Number.isSafeInteger(revision) && revision >= 1`，非安全整数在写入前抛 `pack_revision_invalid`。

## 剩余与阻塞

- 用户真实大型整合包路径（P0-3）。
- 第二台真实设备/跨公网（P0-2、成员实时同步）。
- Windows/Linux 实机安装、启动与升级；macOS x64 真实 Intel 运行。
- alpha.15→alpha.16 真实升级验证（本轮按用户要求停止测试，未执行）。

## 下一条任务

1. 用已解压的公开 alpha.15 客户端完成真实升级验证并记录数据保留证据。
2. 用户提供真实整合包路径后完成 P0-3。
3. 有第二设备时完成跨设备验收。
4. Windows/Linux 实机与 macOS x64 真实 Intel 运行验收。

# 历史记录（只作当时证据；旧恢复命令与仓库可见性不再适用）

## V1.6 UI 2.0 第一批检查点（2026-12-07）

- 软件版本：`0.1.0-alpha.6`；目标 ACTIVE。
- 新增 `src/frees/styles/{tokens,base,components,layout}.css`：深色优先语义 tokens、浅色/系统主题、统一按钮/输入/对话框/菜单/标签页/进度/空态，并给未迁移页面提供兼容变量与组件样式。
- `App.vue` 重建为桌面壳：可折叠侧边栏、游戏/发现/系统分组、顶部返回/前进/面包屑/下载任务/更新提示/主题切换、底部玩家与版本；普通页面渲染错误改为局部错误条，不再直接进入全局致命页。
- 首页重建：真实最近实例继续游戏、游戏库预览、私人世界预览、必要提示；安装按钮进入游戏库。
- 游戏库重建：搜索、排序、网格/列表、封面、启动与更多菜单（重命名、内存、复制、目录、校验、导出、删除），删除/重命名/内存使用统一 Dialog。
- 安装向导：四步（版本/加载器/实例名/安装），动态 Minecraft 与 Forge/Fabric/NeoForge 版本；安装调用现有 `createInstance`，任务进入下载中心。
- 实例详情：`/instance/:encodedPath`，包含概览、模组、日志、设置；模组继续使用 `InstanceModsService` 与 Modrinth 搜索安装，日志使用 `InstanceLogService`。
- 私人世界列表页与房间详情“启动并进入世界”真实接入 `startRoomServer` + `launchClient`；房间概览隐藏房间 ID/哈希/设备 ID，更新过时批次文案。
- 第二批：下载中心按 Steam 式活动任务展示；资源中心改为市场布局并显示 Modrinth 图标；整合包/同步页改为私人世界入口，不再保留 D3/D4 占位文案；设置改为分类布局（外观/玩家身份/下载/软件更新/关于），主题切换真实生效并支持跟随系统。
- 删除被替代的 `FreesCraftHome.vue` 与 `FreesCraftStoragePage.vue`；旧页面统一套用新 tokens/兼容组件。
- 模组市场：复用资源市场页新增“模组”标签与 `/mods` 入口，安装走 `InstanceModsService.installFromMarket`，资源包/光影共用同一搜索与列表逻辑。
- 权威快照链：共享清单携带当前托管租约；接收端校验租约签名、房间、持有者公钥、提交序列，并将快照与本地最新快照比较，拒绝回滚和未经父摘要连接的分叉。
- 错误隔离：Vue 组件、window error 与未处理 Promise 不再直接把整个启动器变成致命页；初始化失败仍保留全局重试/诊断入口。
- 主机唯一性加强：初始托管申请仅允许房主本地身份；`deleteHostLease` 写入确定性释放标记，已释放的房间不能再次通过初始申请获得写权，必须走签名移交或人工恢复。
- 渲染验收：CDP 截图检查深色游戏库、首页、安装向导、实例详情、设置、资源中心、下载中心与浅色首页；中文与长名称可读，无白屏/横向溢出。

## V1.5 完整平台批次检查点（2026-12-07）

- 软件版本 / 提交：`0.1.0-alpha.5` / 本条批次
- 动态元数据：`VersionMetadataService` 返回 929 个 Minecraft 版本（103 正式版，最新 26.3）和 255 个 Fabric 加载器；实例页按正式版/快照/全部和搜索筛选，加载器版本随游戏版本加载。
- Java 匹配：启动改用 `getAutoSelectedJava`（解析后的版本、加载器、实例 Java 偏好），不再固定要求 Java 17；未匹配时明确报 `java_incompatible:<requirement>`。
- 启动分流：新增 `launchInstance` 单人启动；`launchClient(roomId)` 仅在该 roomId 的实时服务端存在时传入 `127.0.0.1:<gateway>`，不再读取全局陈旧端口。
- 模组服务端：Forge/Fabric/NeoForge 经 `VersionInstallService.install({type:'server'})` 安装，`resolveServerVersion` + `@xmcl/core` `generateArgumentsServer` 启动；服务端 classpath 补充 vanilla bundler jar；整合包只复制非 client/side 文件。
- 真实 Fabric 证据：服务端日志 `Loading Minecraft 1.20.1 with Fabric Loader 0.16.14`、`Done (5.987s)`；Fabric 客户端 `Connecting to 127.0.0.1, 64328`，服务端 `Frees_6602 logged in with entity id 212`、`joined the game`；安全停服生成快照 #2（25 文件）。
- 模组中心：`InstanceModsService` 本地列表/启用/禁用/删除；`ModrinthV2Client` 搜索与 `installFromMarket` 安装，实测安装 `sodium-fabric-0.5.13+mc1.20.1.jar`。
- 整合包导入：`ModpackService.openModpack` + `importModpack` 支持 `.mrpack` / `.zip`，实测导入生成 `Frees Test Pack-1.0.0`（Fabric 0.16.14）。目录导入调用 `InstanceIOService.parseLauncherData/importLauncherData`。
- 整合包导出：`ModpackService.exportModpack` 生成 MRPACK 到下载目录，实测 `Frees Fabric Test-1.0.0.mrpack`，含 Sodium 与 `modrinth.index.json`（Fabric 0.16.14 / 1.20.1）。
- 实例管理：搜索、打开目录、重命名、复制、安全删除（确认后删除文件）、每实例内存与 latest.log 查看。
- 下载中心：新增独立页面轮询底层 `kTasks` 活动任务，显示类型、状态、真实进度/总量、当前 URL 与错误；无总量时明确显示不可用，不伪造百分比。
- 资源中心：新增页面按实例管理资源包/光影本地文件，并通过 Modrinth 搜索与 `installFromMarket` 安装；带游戏版本筛选。实测资源包搜索返回 Faithful 64x/32x/Legacy。
- 版本管理：实例“校验修复”先刷新本地版本列表并按 runtime/加载器解析真实版本 id，再调用 `VersionInstallService.install({type:'repair'})`；实测 Fabric 实例解析为 `1.20.1-fabric0.16.14` 并完成校验。

- 安全：无本地租约时 `startRoomServer` 不再自动建租约，必须显式 claim 或完成移交；P2P 包写入实际字节上限与父目录 canonicalize 修复（安全审计项）。
- P2P 联机：主机在成员认证后建立独立登录网关并通过 LAN 元数据通告；成员 `TogetherPeer` 自动创建回环 TCP 代理，`launchClient` 仅使用同房间代理端口。单测用回环 TCP 验证 `echo:ping` 隧道通过；联机 UI 暴露主机/成员令牌四步。
- 安全审计修复：整合包只能写入 `mods/config/defaultconfigs/kubejs/scripts/datapacks/structures` 白名单，复制前校验 SHA-256/大小，随后重写 `eula/server.properties`，签名包不能覆盖服务端管理文件。
- 跨设备世界快照：复用同一 P2P 文件通道，共享签名快照与 `world-objects/` 内容对象；接收端校验房间/包摘要/签名主机/租约成员资格、逐对象大小与 SHA-256，全部通过后才写入本地快照库。实测主机共享快照 #2（25 对象，19,038,667 字节）。
- CI：Windows x64 与 Linux 构建成功；macOS 私有仓库的 `macos-14` 不可用、`macos-13` 长时间排队，工作流改用 `macos-15-intel` 交叉构建（待下一次运行验证）。
- 0.1.0-alpha.5 本地打包（无签名/未公证，identity=null）：
  - `frees-craft-0.1.0-alpha.5-arm64.dmg` `7a14e8e141ac75266779e9d2f0c967e710e5ea88bd932ab0c1e43e0ff7a8a79d`
  - `frees-craft-0.1.0-alpha.5-x64.dmg` `5c040f7dcf789828d7bbc117f11ff4cc848e705a0bade7ccb1b3c69361e8c193`
  - `frees-craft-0.1.0-alpha.5-darwin-arm64.zip` `41dfffe3c98c90a582de462a22298aa95898705fdce1f5edfd344257c6e3fb99`
  - `frees-craft-0.1.0-alpha.5-darwin-x64.zip` `edd901eda48cc394d004375d3b1a3c5d2481f4f0641566ed469274c103810336`
- 未完成：多成员并发会话（当前单 session 槽位）、下载中心仅显示当前活动任务（无历史/暂停/限速）、整合包事务 staging 的完整化与回滚、NAT 跨网络真机验证；发布 Secret 仍待用户授权。

## V1.4 极速批次检查点（2026-12-07）

- 时间 / 阶段 / commit：2026-12-07 / V1.4 ACTIVE / 本条批次
- 真实客户端证据（macOS ARM64，非无头/非 TCP 回显）：
  - `FreesCraftService.startRoomServer` → 真实官方 1.20.1 服务端 PID 12260，游戏端口 61477，登录网关 61491；`Done (7.351s)`，`keepInventory=true`
  - `FreesCraftService.launchClient` → 真实 GUI 客户端 PID 12613，客户端日志 `Connecting to 127.0.0.1, 61491`，资源管理器/声音引擎加载完成
  - 服务端日志 `Frees_6602[/127.0.0.1:61529] logged in with entity id 144 at (-6.5, 83.0, -5.5)`、`Frees_6602 joined the game`
  - 截图 `/tmp/fc-game.png` 显示 Frees Craft 窗口与 Minecraft 1.20.1 世界、快捷栏、生命值和聊天
  - `stopRoomServer` → `Frees_6602 left the game`、`Saving worlds`、全部维度保存完成，状态 `stopped`
- 本批次实现：
  - 服务端世界快照：安全停止自动备份；`createServerSnapshot` / `restoreServerSnapshot` 直接操作真实服务端世界目录；快照摘要写入签名托管租约
  - 主机移交：`fh1.` 出带外令牌四步流程（提案 / 目标签名 / 旧主机释放 / 目标激活），双方 Ed25519 签名、租约任期与最终快照校验
  - P2P 整合包同步：认证会话内清单交换（`freesPack` 嵌入签名清单）、SHA-256 差异、逐文件大小/哈希校验、临时文件原子替换、路径穿越与符号链接拒绝
  - 软件更新：固定 Ed25519 公钥校验 `update-manifest.json`；私有仓库令牌经 `safeStorage` 保存；设置页检查更新
  - 发布：`tools/release/sign-update.mjs`、`verify-update.mjs`、`.github/workflows/release.yml`；Windows NSIS/portable、macOS DMG/ZIP、Linux AppImage，无商业证书
  - 遗留窗口：日志窗口与迁移窗口改为独立品牌页面；删除旧浏览器窗口、旧 Vuetify/i18n/UnoCSS 渲染插件、`FREES_DIAG` 依赖追踪
- 真实命令结果：
  - `pnpm test` → 16 files / 64 tests passed
  - `xmcl-runtime check` / `xmcl-keystone-ui check` / `xmcl-electron-app check` → EXIT 0
  - `pnpm --prefix xmcl-keystone-ui build` → EXIT 0；`verify-bundle: OK … 16 chunks`，包含 `logger` / `migration` 独立入口
  - 更新清单本地签名/验签通过；篡改版本后验签失败（exit 1）
  - `RELEASE=true pnpm --prefix=xmcl-electron-app build` → EXIT 0；生成未签名 macOS ARM64/x64 DMG 与 ZIP，`identity explicitly is set to null`
  - 产物 SHA-256（本机）：
    - `frees-craft-0.1.0-alpha.3-arm64.dmg` `7c639087cd39c56b44e38d4f0bf51f7446b7846a8afbe8761179e7dcd382fb37`
    - `frees-craft-0.1.0-alpha.3-x64.dmg` `a264d241db070b513914e42c7b3af7920ed12e867254a4d30f221041a884db03`
    - `frees-craft-0.1.0-alpha.3-darwin-arm64.zip` `cb49158159c8dbaa0a5bb6338c80ad659c1c3b9e3e181590a63b4560716f4551`
    - `frees-craft-0.1.0-alpha.3-darwin-x64.zip` `cb68313d02d6fd1a420f58d308f940c74be2f7eae74d631b6bd4b8ae8a3f816a`
  - 首次 x64 打包因开发进程并发重建 `dist` 导致 `index.js` 缺失；停止开发进程后重跑两架构均成功，CI 无此竞争
- CI / 发布流水线实况：
  - 根 CI run `47696842464` → success（56s），commit `1a4c88f`
  - 手动触发 Release run `47696990428`：macOS 任务因私有仓库不能使用 arm64 大运行器立即失败（`macos-14-arm64-us-xl` 不支持），Windows/Linux 继续
  - 已修正 `release.yml`：macOS 改用 `macos-13` 交叉产出 ARM64+x64；产物收集移到工作区根目录；Electron 工具缓存移出 ESM 仓库（Linux 的 `icon-tool.js` 因根 `type: module` 被当作 ESM，报 `require is not defined`）
  - 重新触发需要新 commit；发布签名任务仍需仓库 Secret `FREES_UPDATE_SIGNING_KEY`
  - 第二次 Release run `47696990428`：Windows x64 job success（NSIS + portable 完成），Linux 因 ESM/CommonJS 缓存路径失败，macOS 运行器取消
  - 安全审计发现并修复：P2P 包写入父目录 canonicalize、实际接收字节上限与恶意主机断链；发布版本严格 semver 校验并经环境变量传入签名步骤
  - 第三次 Release run `47697691206`（修复缓存与 runner 上下文后）已排队执行
- 未完成 / 外部依赖：
  - GitHub Actions 发布需要一个已配置的 `FREES_UPDATE_SIGNING_KEY` secret（本机私钥位于仓库外 `~/.frees-craft/update-signing-key.txt`；自动写入 secret 被权限策略拒绝，需用户授权后执行）
  - 私有仓库 release 下载仍需用户提供 GitHub 令牌；未嵌入任何令牌
  - 跨公网两台真实设备、跨运营商 NAT、真实 Forge/Fabric 安装、Windows/Linux 实机启动尚未验证
  - macOS 包为无签名/未公证构建，首次打开需用户手动允许；不关闭 Gatekeeper/SIP
- 下一项具体任务：
  1. 重启 Electron 开发进程，验证新服务与页面加载、服务端快照自动备份
  2. 在本机执行 macOS DMG/ZIP 打包并记录哈希
  3. 配置发布 secret 后运行 release workflow，核对私有 release 资产与签名清单
  4. 继续实例/加载器管理与跨网络真实设备验证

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

## 历史下一步（已被顶部当前恢复点取代）（D2 剩余）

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
