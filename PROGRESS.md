# PROGRESS — 唯一当前恢复点

- 项目状态：ACTIVE
- 当前开发规范：V1.8.2
- 当前里程碑：PLAYABLE_MULTIPLAYER_AND_AUTO_RELEASE — **ACTIVE / PARTIAL**
- 软件版本：`0.1.0-alpha.12`（VERSION 权威，已同步包元数据）
- 时间：2026-12-07，Asia/Shanghai
- 仓库：https://github.com/Frees-Ling/frees-craft，PUBLIC，main
- 上一已推送基线：`191a0d2`；本批提交以 `git log -1` 为准。

## 三个目标的真实状态

### PLAYABLE_MULTIPLAYER — PARTIAL

已完成：
- `createOffer`/`acceptOffer` 现在真正把 ICE servers 传入 `createManualPeer`；此前 `stun` 参数从未接线。
- 未配置时自动使用内置公共 STUN（Google/Cloudflare），普通用户无需填写；失败不作为永久可用性承诺。
- 可选 TURN URL/用户名/凭据：凭据写入系统密钥存储，配置文件 0600；地址仅允许 stun/stuns/turn/turns，限制数量、长度与控制字符。
- 手动 SDP、邀请凭据、多成员独立会话、独立 TCP 网关、Ed25519 设备认证、整合包事务、进入世界前自动准备与主机移交保持既有实现。
- 房间页新增 STUN/TURN 配置区与说明；留空即用内置 STUN。

尚未完成（真实外部条件）：
- 第二台真实设备/跨公网实际进入同一世界未验证；本机没有合法通用 TURN 中继授权，严格 NAT 场景仍会失败并需如实提示。
- 未用用户真实整合包启动客户端/服务端做实际联机；未修改或复制用户存档。需要用户提供整合包路径并允许启动游戏。
- 自动信令（无需手工复制连接码）仍未实现：缺合法、可长期使用的公共信令/发现服务；不得盗用 XMCL/PCL 私有接口。

### AUTO_RELEASE — IMPLEMENTED，等待首次真实流水线验证

- 已验证本地 `$HOME/.frees-craft/update-signing-key.txt`（0600）与 `tools/release/update-public-key.txt`、客户端内置公钥一致；签名/验签往返成功。
- 已通过 stdin 配置 GitHub Actions Secret `FREES_UPDATE_SIGNING_KEY`（名称存在，时间 2026-12-07T12:08:19Z），未输出私钥。当前无历史 Release/Tag。
- `release.yml` 已改为：main push 触发 → 读取/校验 VERSION → 查询 Release/Tag → 已发行跳过、同提交 Draft 恢复、Tag/提交冲突拒绝 → Core/Runtime/API/Renderer/Electron/秘密扫描门禁 → 三平台构建固定 SHA → 正式 Ed25519 签名并用内置公钥验签 → SHA256SUMS → 拒绝向更新流降级 → 创建/核对 Tag → Draft 上传 → 逐文件大小核对 → 公开 Release。
- 全局 `release-global` 并发锁；已发行版本不覆盖；同一工作流内完成 Tag 与 Release。
- 构建仅收集真实安装包，避免各平台 electron-updater yml 合并冲突。
- 尚未执行：本次 push 后的真实 Actions 构建/签名/公开发布。

### AUTO_UPDATE — IMPLEMENTED，等待真实升级验证

- Alpha/Beta/Stable 渠道严格筛选；Stable 不会收到 Alpha，Beta 不会收到 Alpha。
- 更新说明（Release notes）展示；启动及每约 30 分钟检查，带随机抖动与失败退避；结果缓存，避免设置页重复请求。
- 已下载包记录持久化，重启后可复用；安装前再次 SHA-256 校验。
- Windows 只对 `-setup.exe` 执行静默安装，Portable 仅显示位置；macOS/Linux 为校验后手动安装。
- 新增更新维护锁：进入安装后拒绝新的启动、开服、整合包同步与会话创建，缩小检查与退出之间的竞态窗口。
- 尚未完成：真实旧版→新版安装/升级验证（macOS ARM64 优先，Windows 实机后续）。

## 当前验证证据

- `xmcl-runtime-api`、`xmcl-runtime`、`xmcl-keystone-ui` 类型检查通过。
- `xmcl-runtime/frees` 11 文件 / 67 测试通过；ICE 配置、更新渠道、加载器、存储、数据包等单测通过。
- 根 `pnpm exec tsc --noEmit` 通过；`release-decision.test.ts` 9 测试通过。
- 未启动 Electron/真实游戏；未执行真实跨设备联机。

## 外部阻塞

- 合法公共信令/自动发现服务与通用 TURN 中继授权：不存在符合“零服务器运维”要求且可合法长期使用的方案。
- 第二台真实设备/跨网络环境：用于真实公网联机验收。
- Windows/macOS 真实安装与升级实机：本次可优先验证 macOS ARM64。
- 用户真实整合包路径与启动授权：用于真实客户端/服务端联机。

## 下一条具体任务

1. 提交并推送 alpha.12，观察 GitHub Actions：resolve → checks → 三平台 build → sign → draft → publish；失败则按日志修复，不跳过门禁。
2. Release 公开后，在本机 alpha.11/alpha.12 客户端验证匿名检查、下载、验签、安装或手动确认升级。
3. 在用户提供真实整合包与第二设备后完成真实联机；修复实际阻塞，不只做模拟测试。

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
