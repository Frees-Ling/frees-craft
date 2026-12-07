# PROGRESS — 唯一当前恢复点

- 目标：ACTIVE；当前规范 V1.7，按 Phase A→G 开发，历史 D0→D7 仍为真实验收关卡。
- 时间：2026-12-07，Asia/Shanghai。
- 版本：`0.1.0-alpha.10`（私人世界视觉完善与本地模组导入）；接管基线 `f8f4bc3ea142bf0ae271d16e043687520596c773`（工作区当时干净）。alpha.7 功能提交 `69c97a23e7fe69c8a0eb14223bfbed907f240723` 已推送；alpha.8 功能提交 `0dc5b8f9777a32e0b6676761706b50710b29130c`、alpha.9 界面修复 `8b77fd9` 已推送 main；当前alpha.10批次提交见git log。
- 远端：https://github.com/Frees-Ling/frees-craft，PUBLIC，main。已通过 gh repo view 与 git ls-remote 核验。
- 环境：macOS ARM64；Node v26.10.0 / pnpm 11.10.0；接管可用磁盘约 12 GiB，不执行全量重装或清理用户数据。
- 上游：保留 vendored 工作区；固定 `60df9b32e7197a94ac3c3ed3915da2e66bed8c05` / 0.75.0 / MIT；2026-12-07 ls-remote HEAD 仍相同，许可证实际读取。构建方式为现有 pnpm 工作区/Vite/Electron。

## 当前批次：私人世界视觉完善，已接续主线

- 五个标签页已改用新 tokens/UI 组件和独立 room-detail.css：紧凑概览、状态条、成员与邀请、对齐规则表单、整包高级校验详情、全宽快照历史与可展开托管工具。
- 普通视图收起UUID/设备ID/公钥/完整哈希；所有原有签名/同步/托管/恢复 handler保留，未改变权限和写权语义。
- 已复查真实Electron深色五页、960宽规则表单和浅色成员页；无横向溢出。邀请只打开表单未生成；未修改规则/存档或启动服务端。
- 主线新增实例本地JAR导入/打开mods目录，继续复用InstanceModsService。3个导入边界测试通过；合并增量18文件71测试通过，renderer类型/构建/scoped lint通过；真实文件选择与安装尚待验收。
- 最后读到本机状态：游戏0、下载任务0、服务端stopped、手动会话failed；没有打断活动世界。SDP重复应用曾报signaling state stable，留待联机主线诊断。

## 临时界面修复已完成，接续主线

- 网格/列表旧菜单受父容器 overflow 裁切，改为 Teleport 独立浮层并根据视口定位；7项操作与删除完整可见，支持Esc/方向键。
- 列表改固定Grid列对齐、窄窗口适配，修正搜索图标；首页最近实例和游戏卡片增加操作菜单与删除确认。
- 3个定位测试 + 6个既有删除安全测试通过；renderer类型/构建与scoped lint通过。
- 实际Electron：网格、列表、首页删除确认均可打开并取消；960×640菜单未裁切，列表启动列横坐标一致，实例保持4、游戏/任务均0。未删除用户数据。
- alpha.8 Core/桌面 CI 均已通过。临时修复提交后继续主线本地模组导入、批量启禁与重复ID提示。

## alpha.8 已实现与实际验证

- 新增运行中游戏页面：事件驱动客户端列表、独立结束/强制结束确认；在运行时核对 launchId，避免旧 PID 误操作和服务端混入。
- 新增默认游戏设置：内存模式/边界、JVM/游戏参数、窗口/全屏、隐藏/日志行为；保留表单以外设置，独立实例覆盖继续有效。
- 新增 3 文件 / 11 测试通过；合并增量 16 文件 / 65 测试通过，runtime/renderer/Electron 类型检查通过，renderer 构建通过，新增文件 lint 0/0。
- 两个真实原版客户端 PID32223/32471 同时就绪，经UI逐个确认结束，关闭第一个后第二个仍运行；最终本批进程全部退出。未进入世界。
- 实际 Electron 全局日志开关修改→保存→重载持久化通过；内存设置保持；已恢复原日志偏好。
- alpha.7 GitHub Core CI `47711105369`、Desktop checks `47711105314` 均 success（含Runtime/Renderer/Electron/秘密扫描）。

## alpha.7 已实现（不等于全部验收通过）

- 统一 AGENTS/CLAUDE/PROMPT/README 当前规则、公开仓库与恢复入口；71 项功能矩阵见 `docs/FEATURE-MATRIX.md`。
- Java 独立管理页：真实扫描/添加/验证、供应商元数据目录下载、更新查询、全局/实例偏好及上游兼容性诊断。卸载仍未实现。
- 加载器：动态 Quilt/独立 OptiFine，创建前后端兼容核验；不显示手填未知版本，不伪造未知总量进度。新增实际游戏启动尚待验收。
- 实例启动设置拆组件：全局继承/独立内存、参数、窗口与启动器行为；复用 XMCL 全局启动配置生成器。
- 普通整合包中心：Modrinth 搜索/排序/分页/版本/更新说明/安装，本地文件和目录预览后导入，补齐运行依赖后才报告成功，MRPACK 导出；CurseForge/FTB 在线入口未完成。
- 下载中心：真实全量任务、会话历史、状态筛选、取消/清除、字节速度/ETA；统一 app feed，仅活动期间轮询，活动通知驱动；暂停/通用重试/持久历史未实现。
- 更新：默认匿名公开下载，旧 PAT 不自动复用；保留 Ed25519/SHA256，增加大小/来源/tag约束；下载纳入任务中心，取消/校验失败清理临时文件且保留旧产物。无自动安装。
- 本地日志：复用 crash analyzer，补 JVM/认证/文件/网络线索、搜索、脱敏复制与导出，不声称确定根因。
- 正式 Electron 启动删除 5 个非产品插件和 2 个 AI 服务入口；删除 AgentControl 24 文件/6,488 行，依赖数量不变；本地空能力配置替代远程 Flights，禁用遥测。共享依赖 DEFER 见 `docs/12-runtime-scope.md`。
- 版本检查：VERSION 权威，check-version 可同步包元数据并拒绝 tag/输入不一致；分层 desktop CI 和秘密扫描；Release 禁止覆盖已有版本，Alpha prerelease，macOS ARM64 原生运行器。

## 当前验证证据（持续补充）

- 根 `pnpm test`：18 文件 / 74 测试通过；本批上游增量 13 文件 / 54 测试通过。根 `pnpm exec tsc --noEmit` 通过。
- Runtime/API/Electron/Renderer 类型检查通过；Renderer build 和 Electron compile 通过，verify-bundle 无 orphan helpers。
- 更新传输与真实临时文件/开发版本：11 测试通过；Java/加载器/设置/包安装的针对测试通过；日志诊断 3 测试通过。
- 实际 Electron 开发页 `http://localhost:3000/index.html`：Java 扫描显示完成；Modrinth 包市场真实返回 12 项与总数；无横向溢出。匿名更新真实返回“暂无公开版本”，当前软件版本正确为 alpha.7。原版1.20.1已真实到达主菜单并截图，测试进程已退出。
- 最新主进程启动段无 AgentControl/MCP listener、Flights、Telemetry 日志；不会把这项当成全部遥测依赖清理完成。
- 截图位于 `/tmp/frees-craft-v17-*.png`，仅本机临时证据、不提交。详细命令/限制/清理结果见 `docs/13-v17-validation.md`。

## 首个恢复任务

- 本批账户/皮肤、合法 Microsoft 配置门禁、显式单人账户选择、离线房间身份隔离、本地存档/截图面板均已实现；真实 Microsoft 登录/上传与完整本地世界操作尚待验收。
- 设置实际验证 512/1536 MB 保存和重载通过；发现并修复路由旧实例引用/重名保存清空名称，3个服务回归通过；原有实例已恢复，本批临时实例已清理，实例数恢复4。
- alpha.7/alpha.8 Core与Desktop CI均success；alpha.9临时修复已推送。alpha.10提交后先核对对应CI结果；签名Secret缺失不触发安装包发布。
- 下一批先验收已接入的真实JAR导入，再补批量启禁、依赖诊断/模组更新与版本详情，继续矩阵未完成功能。B13多实例运行/停止和全局默认设置已实现并做上述真实测试，平台优先级等仍未实现。普通整合包完整真实安装/PCL-HMCL导入、新增加载器实际启动分批验证。
- 明确下一条命令：`git status --short`，然后 `gh run list --repo Frees-Ling/frees-craft --limit 6` 检查本批提交的 CI（若尚无推送，则先完成已授权提交/推送）。不要重做接管调查。

## 外部阻塞与最终未验收

- 受信任更新签名 Secret、合法 Microsoft public-client 配置、授权第三方信令/TURN、第二台跨网络真实设备、Windows x64 实机条件。
- 多成员 session 仍需完成；房间整合包 staging/恢复事务、权威链/移交/故障恢复需最终真实多机验证。
- 全新安装、所有声明加载器游戏启动、真实包导入/更新、Windows/macOS 升级、性能及全部 UI 状态仍未完成集中验收，禁止 COMPLETE。

---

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
