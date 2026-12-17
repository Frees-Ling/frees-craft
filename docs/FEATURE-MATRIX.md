# Frees Craft V1.8.4 功能资产与验收矩阵

项目状态 **ACTIVE**；当前里程碑 **PLAYABLE_MULTIPLAYER（V1.8.4 P0 修复，ACTIVE/PARTIAL）**；延期项标注 `Current milestone: DEFERRED`，详见 `docs/ROADMAP-DEFERRED.md`，不参与当前里程碑完成率。调查日期：2026-12-17；本批软件版本 `0.1.0-alpha.17`。同批次新增功能由实现者在提交前更新对应行；该基线不替代 `VERSION`、`PROGRESS.md` 的当前恢复点。

## alpha.17 主流程增量（2026-12-17）

原有行保留历史验证范围，以下为本轮新增证据。参考 [PCL 对照](15-pcl2-acceptance.md)，最终测试结果见 [恢复点](../PROGRESS.md)。

| 范围 | 状态及证据 | 尚待用户环境验证 |
|---|---|---|
| 下载和安装 | IMPLEMENTED：分段回退、短写、取消、镜像 profile 校验；file-transfer 与 installer 本地 HTTP/目录测试 | 真实镜像限速、断网与多加载器实装 |
| Java 和启动 | IMPLEMENTED：固定路径检查、兼容版本选择、供应商回退、启动日志和输出上限；gameLaunchJava、LaunchService、InstallCoordinator | 真实 Microsoft 登录及启动不同版本 JVM |
| 实例与整合包 | IMPLEMENTED：删除前迁移存档、导入临时目录、启停模组冲突回滚、整合包安装依赖；instance、backup、zip_manager、packInstall | 用户大型整合包和跨盘升级 |
| 资源市场与界面 | IMPLEMENTED：按实例绑定结果、下载状态与渠道隔离；resourceScope、downloadCenter、updateNotice | 联网资源下载及切换完整操作 |
| 私人世界 | IMPLEMENTED：私有目录大小写处理、事务完成后释放暂存文件、失败保留原件；packTransaction | 双机跨公网测试，不将回环视为公网 |
| 启动器更新 | IMPLEMENTED：重启后重验签名、版本、平台与 SHA-256；FreesUpdateService、根签名测试 | Windows 安装程序、macOS 手动安装、真实跨版本升级 |

## 读法与证据边界

- 策略：REUSE 直接调用、ADAPT 局部改造、RESTORE 恢复有效上游业务入口、NEW 缺少实现、BLOCKED 外部条件、EXCLUDED 产品明确排除。
- 状态独立于策略：NOT_STARTED / IMPLEMENTING / IMPLEMENTED / VERIFIED / BLOCKED。IMPLEMENTED 仅表示该行范围有实际业务实现，不能代替最终验收；部分接入的大功能记 IMPLEMENTING。
- PCL 栏：`有[Pn]` 有公开证据；`提案[P3]` 上游列表仍为投票/PR，不宣称已交付；`待核` 本次未查得足够证据；`专属` Frees Craft 自有需求。PCL 公开源码随发布同步，不能把 main 当作实时产品状态。
- XMCL 栏描述当前 vendored 工作区真实资产，**不表示 Frees UI 已接入，也不自动表示能直接运行**。旧 composable 的注入上下文/组件依赖须适配。
- E0 = 本次读取代码/接口，未运行该功能；E1 = `PROGRESS.md` 历史实机记录，未在本次重跑；E2 = 对应测试文件存在但本次未执行；E3 = 本批次已执行增量检查（命令与实际Electron证据见 docs/13-v17-validation.md）。没有本次可复现实验的行均不标 VERIFIED。
- 验收栏是完成该行的必要条件，最终还须遵守 `docs/06-delivery.md`、用户 V1.7 集中验收和真实双机/跨平台要求。模拟或回环测试不能替代公网和游戏 GUI。

路径缩写均相对 `upstream/xmcl/`：R=`xmcl-runtime/`；A=`xmcl-runtime-api/src/services/`；C=`xmcl-keystone-ui/src/composables/`；F=`xmcl-keystone-ui/src/frees/`。下文服务名对应同名 `A/*.ts` 合约及 R 的实现，明确例外会标注。

## PCL 一手参考与复用许可

- [P0：PCL 主仓库与同步说明](https://github.com/Meloong-Git/PCL)：仅参考产品能力，未复制其代码。
- [P1：2.13.0.0 官方更新说明](https://github.com/Meloong-Git/PCL/discussions/8875)：Java 扫描/导入、兼容排序、自动下载、实例范围；资源版本筛选与登录异常。
- [P2：2.9.2 官方更新说明](https://github.com/Meloong-Git/PCL/discussions/5880)：隔离、全局/独立配置、内存、CurseForge 历史版本、OptiFine。
- [P3：上游常见问题与功能提案状态](https://github.com/Meloong-Git/PCL/discussions/1930)：模组分组、依赖/重复诊断、存档/截图/资源管理不能仅因需求存在就认定已实现。
- [P4：PCL 整合包实际实现](https://github.com/Meloong-Git/PCL/blob/main/Plain%20Craft%20Launcher%202/Modules/Minecraft/ModModpack.vb)：标准包检测、安装和导出参考。
- [P5：PCL 启动实际实现](https://github.com/Meloong-Git/PCL/blob/main/Plain%20Craft%20Launcher%202/Modules/Minecraft/ModLaunch.vb)：启动、认证、参数与检查参考。
- [P6：PCL 当前变更入口](https://github.com/Meloong-Git/PCL/blob/main/Plain%20Craft%20Launcher%202/FormMain.xaml.vb)：安装与崩溃问题的修复记录。
- [PCL LICENCE](https://github.com/Meloong-Git/PCL/blob/main/LICENCE) 为自定义分发许可/合理使用指南，**不是 MIT**；不得以参考名义大量复制。XMCL 固定来源为 `upstream/XMCL_COMMIT` 中 `60df9b32e7197a94ac3c3ed3915da2e66bed8c05`（0.75.0）；本地 `upstream/xmcl/LICENSE` 为 MIT，必须保留版权及许可证。其他候选库尚未引入，不提前授予兼容结论。

## B — 版本、加载器、实例与启动（优先补齐）

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| B01 动态正式/快照/历史版本、搜索筛选、发布时间 / 游戏 | 有[P0,P2] | 元数据缓存与目录 | IMPLEMENTING：动态目录/搜索/类型筛选 | R/install/VersionMetadataService.ts；F/pages/InstanceInstallWizard.vue | 安装后版本升级计划 | 发布时间、本地目录对照 | ADAPT / P0 | 离线缓存和在线刷新；无硬编码目录；版本日期准确 | E0；E1：929 版本历史记录 |
| B02 Vanilla/Forge/Fabric/NeoForge 安装 / 加载器 | 有[P6] | VersionInstallService、InstallCoordinator | IMPLEMENTED：向导调用 createInstance | R/install/InstallCoordinator.ts；R/frees/FreesCraftService.ts | 对各声明组合补充实机验收 | 安装失败重试细化 | REUSE / P0 | 每个首发加载器真实 GUI 启动并校验修复 | E0；E1：Fabric 1.20.1 服务端和客户端 |
| B03 Quilt/OptiFine 与 Fabric API/Iris 兼容组件 / 加载器 | 有[P2]；其余待核 | Quilt/OptiFine 元数据与安装资产 | IMPLEMENTING：本批次动态Quilt/单独OptiFine选项，后端重验版本 | R/install/VersionMetadataService.ts；R/frees/FreesCraftService.ts getInstanceLoaderVersions；F/pages/InstanceInstallWizard.vue | Fabric API/Iris组件及混装兼容；Quilt/OptiFine实装实启 | 单独加载器选项已有；未提供未核兼容组合 | RESTORE / P1 | 不展示不兼容组合；实际安装启动 | E3：4单测与runtime/renderer类型；OptiFine受实际镜像设置约束 |
| B04 加载器升级/更换/移除 / 加载器 | 待核 | runtime 编辑、版本解析与安装 | IMPLEMENTED：升级/更换/移除/原版转换；运行中与事务门禁、模组确认、组合组件、失败安全顺序 | R/frees/instanceLoaderChange.ts；R/frees/FreesCraftService.ts updateInstanceLoader；F/pages/InstanceDetailPage.vue | 真实六加载器游戏启动验收 | 已接入实例详情 | ADAPT / P1 | 版本可切换，失败不破坏原实例 | E3：11 单测+三处类型检查；真实启动未执行 || B05 本地版本/文件完整性修复 / 游戏 | 有[P3] | VersionService + repair | IMPLEMENTED | R/frees/FreesCraftService.ts repairInstance | 真实损坏修复回归 | 缺失文件报告细化 | REUSE / P0 | 删除测试库文件后修复并真实启动 | E1：Fabric ID 正确解析并完成校验 |
| B06 实例创建/重命名/复制/目录/删除确认 / 实例 | 有[P2]（隔离）；其余待核 | InstanceService | IMPLEMENTED | F/pages/InstancesPage.vue；A/InstanceService.ts | 删除/运行冲突验收 | 一致确认与错误状态 | REUSE / P0 | 复制隔离，删除仅指定实例且保留共享资源 | E0；E1：历史实例操作 |
| B07 自定义图标/分组/收藏/搜索排序 / 实例 | 分组收藏待核 | 实例字段、InstanceThemeService | IMPLEMENTED：收藏置顶、分组持久化与筛选、图标/封面选择、搜索排序 | F/pages/InstancesPage.vue；packages/instance/instance.ts | 真实大列表与重启持久化验收 | 已接入游戏库 | ADAPT / P1 | 重启保持，长名称和大列表可用 | E3：类型检查与实例包218测试；真实GUI未执行 || B08 最近游玩/时长统计 / 实例 | 待核 | InstanceService、LaunchService、pluginUserPlaytime | IMPLEMENTED：进程生命周期记账并在游戏库/详情显示 | F/pages/InstancesPage.vue、InstanceDetailPage.vue；R/playTime/pluginUserPlaytime.ts | 真实崩溃退出记账验收 | 已显示累计时长 | REUSE / P1 | 正常/崩溃退出准确保存时长 | E0：沿用既有实现；真实退出未执行 || B09 游戏目录识别与共享资源/实例隔离 / 实例 | 有[P2,P4] | InstanceIOService、InstanceService | IMPLEMENTED：目录导入前只读预览（实例/版本/加载器/同名/共享目录） | F/pages/InstancesPage.vue；R/frees/FreesCraftService.ts previewLauncherDirectory | 各格式真实实物验收 | 已接入预览 | ADAPT / P0 | PCL/HMCL 真实目录，mods/config/saves 隔离、共享 libraries/assets | E3：类型检查；真实目录未执行 || B10 单人/本机房间/远端房间/正版分流 / 启动 | 有[P5]（普通启动） | LaunchService | IMPLEMENTING：单人及回环房间已实现 | R/frees/FreesCraftService.ts launchInstance/launchClient | 正版房间完整验证 | 路径/账号前检提示 | ADAPT / P0 | 单人不误连；仅 roomId 授权会话可进入网关 | E1：Fabric GUI 回环进入；跨网未验收 |
| B11 自动内存、实例内存/名称 / 启动设置 | 有[P2] | LaunchService、InstanceService | IMPLEMENTED：上游自动内存+实例最大内存 | F/pages/InstanceDetailPage.vue；C/instanceOptions.ts | 自动分配边界验收 | 自动/覆盖来源明确展示 | REUSE / P0 | 保存后实际 Java 命令参数匹配 | E0 |
| B12 JVM/游戏参数、窗口/全屏、环境变量 / 启动设置 | 有[P5] | InstanceData、LaunchService、instanceOptions | IMPLEMENTING：本批次独立InstanceLaunchSettings，内存/JVM/游戏参数/窗口/全屏/启动器行为与继承重置 | F/pages/InstanceLaunchSettings.vue；A/InstanceService.ts；generateLaunchOptionsWithGlobal | 环境变量/平台优先级入口及真实命令/窗口验收；alpha.8新增全局默认游戏设置 | 设置面板已拆分；高级环境待补 | RESTORE / P1 | 解析参数含空格；空数组覆盖与null继承不同；实际参数生效 | E3：2文件9测试及runtime/renderer类型/lint；GUI待验 |
| B13 启动器行为、进程优先级、多实例/停止 / 启动 | 有[P5]（部分） | LaunchService 进程管理 | IMPLEMENTING：事件驱动客户端列表、独立结束/强制结束、运行时launchId校验 | C/instanceLaunch.ts、instanceLaunchCoordinator.ts | 平台能力判断、进程状态映射 | 运行管理页已接入；平台优先级待补 | RESTORE / P0 | 多实例独立停止，退出状态准确 | E3：16文件65增量测试含进程身份与事件竞争；两个真实客户端独立结束通过（docs/13） |
| B14 启动前诊断/缺失修复 / 启动 | 有[P5] | instanceJavaDiagnose、InstallCoordinator | IMPLEMENTING：自动兼容选择、手动 repair | C/instanceJavaDiagnose.ts、instanceVersionInstall.ts | 前检统一、错误到修复动作 | 前检与可执行建议 | ADAPT / P0 | 缺 Java/依赖时准确修复或阻止启动 | E0 |

## J — Java 管理

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| J01 系统扫描、版本/架构/供应商/路径验证 / Java | 有[P1] | JavaService 扫描/验证 | IMPLEMENTED：本批次 /java 真实服务入口 | R/java/JavaService.ts；F/pages/JavaPage.vue | Electron实机验收待补 | 已有列表/扫描/手动添加/路径信息 | RESTORE / P0 | 本机扫描和非法路径均实测，展示真实架构 | E0；E3：Java批次2文件9测试、runtime/renderer类型通过；非GUI验收 |
| J02 Java 目录/版本下载安装与缺失方案 / Java | 有[P1] | JavaInstall、InstallCoordinator | IMPLEMENTING：本批次动态目录+VersionInstallService下载入口 | R/java/JavaInstall.ts；F/pages/JavaPage.vue | 取消/可恢复安装真实验收与任务统一 | 动态供应商/版本目录已有；进度到下载中心 | RESTORE / P0 | ARM64/x64 下载校验、可恢复安装 | E0；E2：JavaInstall.staging/journal.test.ts；本批次未声称实装 |
| J03 兼容自动选择、全局/实例 Java / Java | 有[P1] | getAutoSelectedJava | IMPLEMENTED：本批次全局/实例偏好与诊断 | R/frees/FreesCraftService.ts；F/composables/javaManagement.ts；F/pages/JavaPage.vue | 真实游戏命令与所选结果验收 | 已有全局/实例选择及兼容诊断 | ADAPT / P0 | 多游戏/加载器用元数据判断，禁止固定 Java 主版；手动覆盖须兼容 | E0；E3：Java兼容测试通过，GUI待验 |
| J04 更新、切换、卸载及使用保护 / Java | 有[P1] | JavaService、javaUpdate、getJavaUsage | IMPLEMENTED：实时引用/运行/大小、更新查询下载切换、外部仅移出、受管被引用/运行中拒绝删除 | R/java/JavaService.ts；C/javaUpdate.ts；F/pages/JavaPage.vue、F/composables/javaManagement.ts | 真实平台下载与卸载 GUI 验收 | 已接入 Java 页 | RESTORE / P1 | 拒绝删除运行中 Java；配置引用正确迁移 | E3：Java/管理测试55+34通过；真实卸载未执行 |
## C — 身份、账户、皮肤与资源生态

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| C01 永久设备身份/私人离线身份 / 身份 | 专属 | Frees 专属实现 | IMPLEMENTED | tools/p2p-probe/src/identity.ts；R/frees/FreesCraftService.ts | 重装/异常存储恢复验收 | 现有 setup/identity | ADAPT / P0 | 重启身份稳定；无微软令牌伪造；不使用硬件指纹 | E2：identity/auth/gateway 测试；E1：离线 GUI |
| C02 Microsoft 正版、多账户/切换/刷新/退出 / 账户 | 有[P5] | UserService、MicrosoftAccountSystem | IMPLEMENTING：本批次账户页/资料/刷新/移除/主动选择启动账户，单人启动严格验证令牌 | F/pages/AccountPage.vue；R/frees/FreesCraftService.ts；R/user/accountSystems/MicrosoftAccountSystem.ts | 获授权Microsoft客户端配置与真实登录验收；正版房间绑定schema仍缺 | 已有官方设备码流程，未配置时准确禁用 | RESTORE / P1 | 实际授权/刷新/退出；令牌不入日志/Git；离线房间身份固定 | E3：5启动认证安全单测及类型/lint；真实Microsoft登录BLOCKED |
| C03 合规 Yggdrasil / 账户 | 待核 | AuthlibInjectorService、UserService | BLOCKED：需确认服务授权/配置 | R/authlibInjector/AuthlibInjectorService.ts；A/UserService.ts | 授权校验/来源配置 | 服务管理/账户登录 | BLOCKED / P1 | 合法服务实登，不冒用上游客户端配置 | E0，无外部服务验收 |
| C04 本地皮肤库/导入/Steve-Alex/3D / 皮肤 | 皮肤有[P6]；3D待核 | LocalSkinService、userSkinLibrary | IMPLEMENTING：本批次本地库/PNG导入/模型编辑/纹理预览；无3D | F/pages/AccountPage.vue；R/user/LocalSkinService.ts | 3D模型预览、选中账户装备关系 | 3D预览待补 | RESTORE / P1 | 合法 PNG 实物导入、模型和渲染准确 | E0：本批次接入；E2：LocalSkinService.test.ts |
| C05 正版皮肤上传/披风/玩家资料 / 皮肤 | 有[P6] | UserService.uploadSkin、官方账号系统 | IMPLEMENTING：本批次UUID/资料及正版上传确认与资格判断 | F/pages/AccountPage.vue；A/UserService.ts | 合法客户端/官方账户实测、披风管理 | 披风入口待补 | RESTORE / P1 | 官方账户实测，无离线冒充正版能力 | E0；上传外部授权未验收 |
| C06 Modrinth 搜索/兼容自动安装 / 市场 | 有[P2] | ModrinthV2Client、InstanceModsService | IMPLEMENTED（基础范围） | F/pages/ResourcesPage.vue；R/frees/FreesCraftService.ts searchMarket/installMarket | 复杂兼容声明验证 | 当前基础列表存在 | REUSE / P1 | 对版本/加载器筛选并安装真实文件 | E1：Sodium 1.20.1 安装 |
| C07 市场分页/类别/排序/详情/历史/日志/指定版 / 市场 | 有[P2] | modrinthInstaller、curseforgeInstaller | NOT_STARTED：当前最多20条，无 offset/详情 | C/modrinthInstaller.ts、curseforgeInstaller.ts | 分页/版本选定/side/依赖计划 | 项目详情、筛选与版本列表 | RESTORE / P1 | 分页不重复；指定版安装；未知兼容明确 | E0 |
| C08 CurseForge 市场 / 市场 | 有[P2] | CurseForge 客户端、market 服务 | BLOCKED：fork API 使用许可/Key 未核 | C/curseforgeInstaller.ts；A/MarketService.ts | 合法接口配置和下载策略 | 来源切换、授权异常 | BLOCKED / P1 | 合法 Key 实搜实装；不继承未授权凭据 | E0；未实测 |
| C09 本地 Mod 扫描/解析/启停/删除 / 模组 | 有[P2]（管理）；详细解析待核 | InstanceModsService | IMPLEMENTED（基础列表/启停/删除） | F/pages/InstanceDetailPage.vue；R/instance/InstanceModsService.ts | 元数据图标展示、导入细化 | 可读名称/版本/图标 | REUSE / P1 | 文件启停影响准确；运行冲突提示 | E0 |
| C10 JAR 导入/拖放、批量/分组/搜索排序 / 模组 | 分组提案[P3]；其余待核 | instanceMods、modGroup、InstanceModsGroupService | NOT_STARTED | C/instanceMods.ts、modGroup.ts；A/InstanceModsGroupService.ts | 选择/批量与分组保存 | 批量工具栏、拖放目标 | RESTORE / P1 | 多文件真实导入、非法文件拒绝、分组持久化 | E0；E2：modGroup.test.ts |
| C11 必需/可选/冲突依赖、重复与加载器诊断 / 模组 | 提案[P3]（本地诊断） | modDependencyInstall、modDependenciesCheck | NOT_STARTED：基础 installMarket 未接完整计划 | C/modDependencyInstall.ts、modDependenciesCheck.ts；util/modDependencies.ts | 去重/冲突/安装计划协调 | 依赖计划及未知提示 | RESTORE / P1 | 有依赖真实 Mod 安装；缺失/重复/冲突固定样本 | E0；E2：modDependencyInstall.test.ts |
| C12 更新/降级/批量、历史与更新前备份恢复 / 模组 | 待核 | modUpgrade、modSnapshot | NOT_STARTED | C/modUpgrade.ts、modUpgradeManifest.ts、modSnapshot.ts | 事务更新和安装历史 | 更新列表、差异/回滚 | RESTORE / P1 | 更新失败恢复原版本，不能半更新标成功 | E0；E2：modUpgrade/modSnapshot.test.ts |

## P — 普通整合包中心

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| P01 MRPACK/CurseForge ZIP 文件导入 / 整合包 | 有[P4] | ModpackService.open/importModpack | IMPLEMENTED：本批次文件清单预览确认导入+运行环境补全 | F/pages/PacksPage.vue；F/composables/packInstall.ts；A/ModpackService.ts | 真实两格式包验收 | 缺拖放/范围编辑；当前展示前60文件不截断安装清单 | ADAPT / P1 | 两格式真实包，依赖完整可启动 | E1：旧MRPACK导入；E3：3测试验证不提前完成及失败传播 |
| P02 PCL/HMCL/Prism/MultiMC/XMCL/普通目录 / 整合包 | 有[P4]（部分）；跨启动器待核 | InstanceIOService.parse/importLauncherData | IMPLEMENTING：本批次目录解析预览确认导入 | F/pages/PacksPage.vue；A/InstanceIOService.ts | 格式逐一确认与重名冲突策略 | 缺逐项范围选择；显示真实解析实例 | ADAPT / P1 | 每种声明格式真实实例导入并启动 | E0；各实物未验收 |
| P03 Modrinth/CurseForge 在线包市场/详情/版本 / 整合包 | 有[P4] | installModapckFromMarket、ModrinthV2Client | IMPLEMENTING：本批次Modrinth搜索/排序/分页/详情/版本/更新说明/指定版安装 | F/pages/PacksPage.vue；F/composables/packInstall.ts；A/ModpackService.ts | 已有实例更新事务；CurseForge许可与入口；实际在线安装验收 | Modrinth普通中心已替换房间专用入口；缺其他市场/更新 | RESTORE / P1 | 搜索、版本选择、安装后游戏库可启动 | E3：3安装顺序/失败测试；renderer类型通过，GUI/在线实装待验 |
| P04 FTB 及其他格式 / 整合包 | 待核 | 待核合法接口与解析支持 | BLOCKED | A/ModpackService.ts 作为边界 | 接口许可/格式核验 | 按实际可用能力展示 | BLOCKED / P2 | 获合法接口后真实样本；不伪称支持 | 无验证 |
| P05 安全 MRPACK 导出与资源复用 / 整合包 | 有[P4] | manifest、ModpackService.exportModpack | IMPLEMENTED：允许目录清单、上游跳过限制资源 | R/frees/FreesCraftService.ts exportModpack | 多元数据/版本/逐文件范围 | 导出向导、跳过报告 | ADAPT / P1 | 包无 token/密钥/私有世界；重导可复现安装 | E1：Sodium MRPACK 导出 |
| P06 自定义包元数据/历史更新、多格式与服务端导出 / 整合包 | 有[P4]（部分） | ExportFileDirective、InstanceIOService.exportInstanceAsServer | NOT_STARTED：当前固定版本1.0.0及作者 | A/ModpackService.ts、InstanceIOService.ts；C/modpack.ts | 可再分发校验和客户端/服务端拆分 | 文件范围、元数据、格式/side | RESTORE / P1 | 客户端 Mod 不进入服务端；更新失败恢复 | E0 |

## D — 下载、资源、存档、诊断与产品体验

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| D01 多任务/队列/文件与任务进度/历史 / 下载 | 有[P0]（下载）；历史待核 | kTasks、TaskMonitor、任务事件 | IMPLEMENTING：本批次全任务/会话历史/运行完成失败筛选/取消清除/速度与字节ETA | F/composables/downloadCenter.ts、taskFeed.ts、taskPresentation.ts；F/pages/DownloadsPage.vue | 队列、持久历史、P2P/更新统一纳管 | 已有多任务树与状态；缺全部业务覆盖 | RESTORE / P1 | 页面切换不中断；并发可见；未知总量不伪造；敏感URL去凭据与query | E3：tools/task-feed.test.ts 5通过；事件激活+仅运行时750ms单例轮询，非逐文件推送 |
| D02 暂停/恢复/取消/重试、速度/ETA / 下载 | 待核 | Task 能力随任务类型不同 | IMPLEMENTING：本批次取消/真实速度/字节ETA | F/composables/downloadCenter.ts、taskPresentation.ts；R/infra/task.ts | 暂停/恢复/重试上下文与能力声明 | 缺按任务类型的暂停/恢复/重试 | ADAPT / P1 | 不支持暂停时不显示假暂停；网络中断可恢复 | E3：task-feed回归5通过；UI验收进行中 |
| D03 并发/镜像/代理/限速/缓存校验 / 下载 | 有[P0,P2]（部分） | BaseService/HTTP、InstallCoordinator | IMPLEMENTING：设置最大 HTTP 连接数 | F/pages/FreesCraftSettings.vue；R/install/InstallCoordinator.ts | 代理/限速配置与合法源切换 | 网络设置、缓存来源 | RESTORE / P1 | 配置重启保留；校验缓存复用；失败不标成功 | E0；历史并发设置记录 |
| D04 资源包/光影搜索安装/本地删除 / 资源 | 提案[P3]（管理） | InstanceResourcePacks/ShaderPacksService | IMPLEMENTED：市场、本地导入、真实启停/优先级、光影切换与回滚 | F/pages/ResourcesPage.vue；F/composables/resourcePackManagement.ts | 真实游戏内顺序/光影生效验收 | 已接入资源中心 | REUSE / P1 | 真实文件安装、options 生效、光影缺加载器提示 | E3：纯逻辑+类型检查；游戏内未验收 || D05 资源包优先级/启停/预览/更新/导入 / 资源 | 提案[P3] | InstanceOptionsService、ResourcePackPreviewService | IMPLEMENTED：options.txt 启停与优先级、导入、compat、Modrinth 更新 | F/pages/ResourcesPage.vue；A/InstanceOptionsService.ts | 复杂资源包预览器仍 DEFERRED | 已接入 | RESTORE / P1 | 游戏内顺序/选择生效，zip导入和预览可用 | E3：写后回读校验；真实游戏未执行 || D06 单人世界列表/图标/版本/时间/体积 / 存档 | 提案[P3] | InstanceSavesService.watch/getInstanceSaves | IMPLEMENTING：本批次独立面板接真实元数据、图标、搜索与时间排序 | F/components/InstanceSavesPanel.vue；R/instance/InstanceSavesService.ts | 大小统计、运行锁；外部游戏无法检测 | 父页面待接入/真实GUI验收 | RESTORE / P1 | 真实 level.dat 信息、损坏存档局部报错 | E3：面板类型检查与lint；非实际用户存档验收 |
| D07 世界导入导出/改名/复制/删除确认/数据包 / 存档 | 提案[P3] | saves/datapacks | IMPLEMENTED：数据包列表/导入/删除/真实 level.dat 启停；改名/复制仍 DEFERRED | F/components/InstanceSavesPanel.vue；R/instance/datapackToggle.ts、InstanceSavesService.ts | 世界改名/复制 DEFERRED | 已接入存档页 | ADAPT / P1 | 运行中拒改、备份恢复、拒绝越界 | E3：数据包单测+类型检查；游戏内未验收 || D08 单人备份/恢复、计划备份 / 备份 | 待核 | BackupService、backup composable | IMPLEMENTED：自动备份 UI、间隔/数量/天数/容量、事务恢复、删除 | F/pages/StoragePage.vue；R/backup/BackupService.ts、autoBackupRetention.ts | 真实恢复与跨进程一致性验收 | 备份与存储页已接入 | RESTORE / P1 | 实际备份恢复校验，明确停服前提 | E3：轮换单测+类型检查；真实恢复未执行 || D09 截图网格/列表/预览/搜索/排序 / 截图 | 提案[P3] | getScreenshotItems、screenshotManager | IMPLEMENTED：本批次面板接真实服务，游戏退出自动刷新 | F/components/InstanceScreenshotsPanel.vue；R/instance/InstanceScreenshotService.ts | 大图量性能/损坏图真实验收 | 父页面待接入/GUI验收 | RESTORE / P1 | 真实图片预览/大列表、损坏文件不白屏 | E3：面板类型/lint；E2：screenshotManager.test.ts |
| D10 截图批量导出/删除/设置封面 / 截图 | 提案[P3] | deleteScreenshots/saveScreenshotAs/setAsInstanceIcon | IMPLEMENTING：本批次图片导入/单张不覆盖导出/设封面/文件夹显示 | F/components/InstanceScreenshotsPanel.vue；A/InstanceScreenshotService.ts | 批量选择/导出；本批次无删除操作 | 批量工具栏待补 | RESTORE / P1 | 仅指定文件操作，重启封面保存，不覆盖既有导出 | E3：类型/lint通过；真实图片操作待验 |
| D11 实时/历史日志、Crash Report 搜索/导出脱敏 / 诊断 | 有[P6]（崩溃）；其余待核 | InstanceLogService、logger窗口 | IMPLEMENTING：当前日志搜索、脱敏复制/导出及规则诊断已接入 | A/InstanceLogService.ts；F/pages/InstanceDetailPage.vue | 实时流/完整Crash Report目录接入 | 历史选择/搜索/复制/导出 | RESTORE / P1 | token/私钥/邀请秘密固定样本不能导出 | E0 |
| D12 OOM/Java/缺 Mod/Mixin/图形及其他规则修复 / 诊断 | 有[P6] | analyzeCrashReport 5 类规则 | IMPLEMENTING：复用5类规则并补JVM/认证/文件/网络线索 | C/instanceCrashAnalyze.ts | 一键修复动作和真实错误日志全矩阵 | 诊断结果、修复入口、原文 | RESTORE / P1 | 固定日志+真实失败；未知原因不做确定诊断 | E0；E2：instanceCrashAnalyze.test.ts |
| D13 深浅/系统主题与统一导航/空错态 / UI | 待核（PCL主题不作同类实现） | Frees UI 2.0 | IMPLEMENTING | F/styles/*.css、F/composables/theme.ts、F/App.vue | fc-*迁移/全部页状态一致化 | 统一 Dialog/减少内联样式 | ADAPT / P1 | Electron 深浅/系统，960×640至1920×1080，键盘/长文 | E1：历史CDP截图，非全矩阵 |
| D14 主色/背景/封面/缩放/快捷键/无障碍 / 个性化 | 待核 | ThemeService、InstanceThemeService | NOT_STARTED（除现有主题/封面展示） | A/ThemeService.ts、InstanceThemeService.ts | 设置持久化、减少动画 | 外观/无障碍面板 | RESTORE / P2 | 实际缩放/键盘/减少动画有效 | E0 |
| D15 路径迁移/缓存/空间统计/安全清理 / 存储 | 待核 | BaseService/存储与迁移窗口 | IMPLEMENTED：真实统计与 safe/shared/user/authority 分类清理；复杂引用图回收 DEFERRED | F/pages/StoragePage.vue；R/frees/storageUsage.ts、FreesCraftService.cleanStorage | 精确回收 Assets/Libraries DEFERRED | 已接入 | ADAPT / P2 | 不删 saves/密钥/配置；任务/游戏运行中拒绝 | E3：5+单测+类型检查；真实清理未执行 |
## E — 私人世界、网络、整合包事务、权威存档

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| E01 永久房间/邀请撤销/成员角色/规则/离线开关 / 房间 | 专属 | Frees 房间签名域 | IMPLEMENTED | tools/rooms/src/room.ts、store.ts；F/pages/FreesCraftRoomDetail.vue | 跨设备撤权时效验收 | 真实成员/运行状态细化 | ADAPT / P0 | 非成员不可加入；撤权拒绝；房主与主机分离 | E2：room/store/session tests；E1：本机房间 |
| E02 身份绑定回环网关/服务端安装 / 房间 | 专属 | @xmcl/core + VersionInstallService | IMPLEMENTED（基本四类服务端流程） | tools/game-gateway/src；R/frees/FreesCraftService.ts | 各加载器与正版实机矩阵 | 异常恢复/玩家状态细化 | ADAPT / P0 | 不暴露离线服公网；改名冒充拒绝；真实四类开服 | E1：Vanilla/Fabric；E2：gateway tests |
| E03 手动 SDP/认证/回环 P2P 备用 / 网络 | 专属 | node-datachannel、Frees session | IMPLEMENTED（单远端） | tools/p2p-probe/src；tools/rooms/src/sessionTransport.ts | NAT实际可达性报告 | 现有高级手动四步流程 | ADAPT / P0 | 两真机跨网络真实 GUI，不可达如实报错 | E2：回环传输；未完成跨网 |
| E04 自动信令/发现/STUN/TURN / 网络 | 专属 | ManualPeer/内置STUN/可配置TURN | PARTIAL：STUN 已真正接线并内置默认；TURN 可配置；自动信令仍缺合法服务 | R/frees/FreesCraftService.ts、iceConfig.ts、SessionManager.ts；F/pages/FreesCraftRoomDetail.vue | 合法公共信令/中继（DEFERRED）；真实双机验收 | 普通用户无需配置 STUN | PARTIAL / P1 | 合法服务+双网真实连接；严格NAT如实提示 | E3：ICE/渠道单测+类型检查；跨网未验证 || E06 房间签名清单/差异/合法资源/逐文件校验 / 同步 | 专属 | Frees pack 与 P2P file channel | IMPLEMENTING | tools/rooms/src/pack.ts、sharedFiles.ts；R/frees/FreesCraftService.ts | 合法公开源选择、拒绝受限再分发 | 加入前安装计划/自动准备 | ADAPT / P0 | 房主签名+版本+哈希+side，缺必需文件不能启动 | E2：pack/sharedFiles tests；E1：传输记录 |
| E07 staging/全包事务/隔离/崩溃回滚恢复 / 同步 | 专属 | 逐文件临时替换，尚非整包事务 | NOT_STARTED | R/frees/FreesCraftService.ts syncPackFromPeer；tools/rooms/src/pack.ts | 持久事务日志、最终验证、原子提交/回滚 | 恢复/失败状态、不提前 READY | NEW / P0 | 进程杀死/断电模拟/网络中断恢复，额外文件隔离 | E0；现有逐文件校验不等于完成 |
| E08 内容寻址快照/父链/签名/租约绑定 / 快照 | 专属 | world.ts、host.ts | IMPLEMENTED（领域与runtime连接） | tools/rooms/src/world.ts、host.ts；R/frees/FreesCraftService.ts | 跨真机恢复链验收 | 快照详情在诊断展开 | ADAPT / P0 | 拒绝回滚、同序不同摘要与未连接分叉；逐对象校验 | E2：world/host tests；基线commit修复同序分叉 |
| E09 安全停服/自动快照/备份恢复 / 世界 | 专属 | Java服务端停止、快照库 | IMPLEMENTED（停服生成） | R/frees/FreesCraftService.ts stopRoomServer/createServerSnapshot | 崩溃后保留最近一致点、运行锁全路径 | 恢复/休眠说明 | ADAPT / P0 | 真实停服保存后生成，恢复后游戏世界一致 | E1：Fabric停服快照#2（25对象） |
| E10 fh1签名四阶段移交/最高任期/释放标记 / 托管 | 专属 | host.ts、handoff状态机 | IMPLEMENTED：P2P 自动交换提案/证书/释放/激活，接收端先验签并核对房间与设备绑定 | R/frees/FreesCraftService.ts；tools/rooms/src/host.ts | 真实双机移交；分区自动选主 DEFERRED | 房间页自动按钮+高级令牌备用 | ADAPT / P0 | 旧服停止→快照→释放→目标恢复；永不双写 | E3：类型检查；真实两主机未验收 |
## F/G — 开源清理、版本、更新、CI 与集中验收

| ID / 功能 / 模块 | PCL | XMCL 资产 | Frees 当前状态 | 可复用文件/服务 | 缺失业务逻辑 | 缺失 UI | 策略 / 优先级 | 验收条件 | 实际证据 |
|---|---|---|---|---|---|---|---|---|---|
| F01 公开匿名签名更新检查/下载 / 更新 | 待核 | FreesUpdateService、Ed25519+SHA256 | IMPLEMENTED：匿名检查、渠道筛选、说明、30分钟抖动/退避缓存、重启复用、维护锁 | R/frees/FreesUpdateService.ts、updateChannel.ts；A/FreesUpdateService.ts；F/pages/FreesCraftSettings.vue、App.vue | 真实升级安装验收（macOS优先） | 普通用户无需PAT；Stable不接Alpha | ADAPT / P0 | 无PAT发现公开release；签名/大小/hash/平台/渠道篡改拒绝 | E3：更新/渠道/资产单测+类型检查；真实Release升级待验证 || F02 定时检查/下载后安装/重启/安全状态/迁移 / 更新 | 待核 | electron-updater与Frees签名下载需核边界 | IMPLEMENTING：启动/每6小时后台检查；签名下载后手动安装 | F/App.vue；xmcl-electron-app；R/frees/FreesUpdateService.ts | 统一更新系统、关键写入安全门、失败恢复 | 安装时机/恢复提示 | ADAPT / P1 | 游戏/托管/事务中不安装；失败可继续旧版 | 未实际升级验收 |
| F03 可信签名发行/平台安装包 / 发行 | 待核 | release.yml、sign-update/verify-update | VERIFIED（首次自动发行）：main push 自动门禁/三平台固定SHA/签名/Draft校验后公开 prerelease | .github/workflows/release.yml；tools/release/*.mjs；PROGRESS.md | Windows/Linux 实机安装与升级待验 | Alpha prerelease，Stable 才 latest | ADAPT / P1 | 已发行版本不重复、旧构建不降级、Draft 不对外 | E3：Release run 47822143755 success；匿名 manifest/签名发布成功；真机升级待验 || F05 删除Agent/MCP/遥测/旧UI无用依赖 / 清理 | 不比较 | 留存AgentService/AgentControl等 | IMPLEMENTING：正式入口Agent/MCP/遥测/Flights已移除，AgentControl24文件已删 | R/agent、agentControl；A/AgentService.ts、AgentControlService.ts | 真实入口图、递归孤儿清理 | 不恢复旧XMCL主界面 | ADAPT / P2 | 核心服务不受损，记录删除/依赖/行数变化 | E3：真实启动无对应监听/日志；DEFER与删除数见docs/12-runtime-scope.md |
| F06 分层类型/renderer/runtime/Electron/安全CI / 工程 | 不比较 | 工作区check/build、根CI | IMPLEMENTING：新增独立Runtime/Renderer/Electron与秘密扫描CI | .github/workflows/ci.yml；各package.json | 远端运行结果与独立E2E job | 无 | ADAPT / P1 | 各层独立可复现；常规提交不全量安装包 | E3：本机根18文件74测试、增量13文件54测试、类型/renderer构建通过；远端CI待结果 |
| G01 首发Windows x64/mac ARM64全新安装实测 / 验收 | 不比较 | 现有打包工程 | NOT_STARTED（完整矩阵） | docs/06-delivery.md；release.yml | 真实设备、账号、包与跨网实验 | 所有UI状态/窗口/键盘检查 | ADAPT / P1 | 用户V1.7最终功能/UI/发布/安全验收 | E1：仅本机部分游戏；不宣称跨平台完成 |
| G02 性能测量/大型包/大型世界/并发 / 性能 | 不比较 | 现有实现待测 | NOT_STARTED | runtime任务/快照/哈希边界 | 真实计时/内存/CPU/体积与缓存率采样 | 只显示实测结果 | ADAPT / P2 | 冷热启动、空闲、扫描、下载、快照有真实数字 | 无数字，禁止编造 |
| X01 公共大厅/陌生匹配/服务器市场/AI/Bedrock/云账户迁移 / 边界 | 不比较 | 部分上游存在 | NOT_STARTED（产品排除） | 上游候选仅用于依赖调查 | 不开发 | 不增加入口 | EXCLUDED / — | 入口无上述功能，保留版权且安全清理孤儿 | 用户明确产品边界 |

## 当前入口依赖地图与恢复顺序

真实主入口 `F/index.ts → F/App.vue → F/router.ts → F/pages/*`，使用现有 `useService/useState` 接 IPC。普通启动器能力由 `InstanceService/VersionMetadataService/VersionInstallService/LaunchService` 等提供；当前部分通过 `FreesCraftService` 转发。本批次 `F/pages/PacksPage.vue` 直接复用 Modrinth 客户端、ModpackService、VersionInstallService、InstanceIOService；普通整合包入口已替换房间卡片，房间包仍在私人世界管理。私人世界域在 `tools/rooms` 和 `tools/p2p-probe`，不重写成熟安装/认证/网络算法。

已保留且可适配的业务资产：`C/java{,Import,Update,InstallerCatalog}.ts`、`instanceJava{,Diagnose}.ts`、`instanceLaunch{,Coordinator}.ts`、`instanceVersion{,Install}.ts`、`instanceOptions.ts`、`instanceMods.ts`、`modDependencyInstall.ts`、`modDependenciesCheck.ts`、`modUpgrade.ts`、`modGroup.ts`、`modSnapshot.ts`、`instanceCrashAnalyze.ts`、`modrinthInstaller.ts`、`curseforgeInstaller.ts`、`modpack{,Installer}.ts`、`instanceSave{,Datapack}.ts`、`screenshotManager.ts`、`user{,Skin,SkinLibrary}.ts`、`login.ts`、`backup.ts`、`taskManager.ts`。文件名存在仅说明候选资产；服务可用性、注入与路由接入分别验证。

本批次 Java 管理已接入，J01/J03 实现待真实运行，J02 下载与J04卸载仍需后续验收/实现。本批次已补启动配置、账户皮肤和存档/截图面板，真实验收与未实现部分以对应行区分。下一批优先：C07/C10-C12模组 → P06整合包导出制作/更新（P03本批次已接Modrinth普通中心，真实安装待验） → D06-D12存档/截图/诊断；D01-D02本批次已补多任务、会话历史、取消及速度，仍缺队列/暂停/重试/持久历史和P2P/更新统一纳管。独立安全批次处理 E05/E07/E10-E11；E04/C03/C08/F03 的外部条件单列阻塞，不能阻止其他开发。集中验收前逐行补命令、环境、结果、证据路径；仅实现未验收保持 IMPLEMENTED，整个项目保持 ACTIVE。


本批次真实证据补充：macOS 启动缓存原版 1.20.1 到可见主菜单，PID 69474，截图 `/tmp/frees-craft-v17-minecraft-1.20.1.png`，测试后进程已退出；这不代替 Forge/Quilt/OptiFine 等新增加载器和跨平台验收。隔离实例的内存配置 512/1536 MB 保存并重载持久化通过，测试实例已清理；真实回归发现并修复详情路由旧实例引用与重名保存清空名称的问题，原有测试实例已恢复。完整命令/限制见 `docs/13-v17-validation.md`。


alpha.10 补充：私人世界详情五个标签页已迁移新tokens与独立scoped样式，技术身份与哈希放高级详情；深色五页、浅色成员与窄窗规则已截图检查。实例详情新增本地JAR导入/打开mods目录，复用InstanceModsService；3个边界单测通过，真实文件选择和安装验收仍未完成（IMPLEMENTED，不标VERIFIED）。批量启禁、依赖诊断和模组更新仍按原矩阵继续。
