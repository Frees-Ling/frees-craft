# ROADMAP — DEFERRED

- 当前规范：V1.8.1
- 当前里程碑：CORE_DELIVERY
- 项目状态：ACTIVE
- 记录时间：2026-12-07
- 说明：本文件只记录**当前里程碑之外**的功能。延期不等于取消；已经可用的实现不因延期而删除。功能矩阵权威仍为 `docs/FEATURE-MATRIX.md`，正式软件版本权威仍为 `VERSION`。

## 里程碑外延期的功能

| 功能 ID | 原始需求 | 当前实现状态 | 尚缺失部分 | 延期原因 | 相关现有文件 | 未来恢复条件 | 必要验收标准 |
|---|---|---|---|---|---|---|---|
| D-ACCOUNT-1 | 更完整的账户系统与多账户管理细节 | 现有账户页、刷新、移除、启动账户选择可用 | 账户分组、详情编辑、批量迁移、失败自动恢复 | 当前里程碑只要求不影响交付的账户基础；真实 Microsoft 凭据受限 | `src/frees/pages/AccountPage.vue`、`src/frees/composables/accountManagement.ts`、runtime `user/*` | 获得合法 Microsoft public-client 配置并完成真实登录验收 | 授权/刷新/退出/多账户切换真实通过，令牌不泄露 |
| D-AUTH-1 | 第三方 Yggdrasil 认证 | 未实现 | 认证服务器、账户类型、皮肤与令牌流程 | 非核心交付，且需逐服务器授权与安全评审 | `runtime-api` 账户实体、`runtime/user` | 明确目标服务与信任模型 | 真实服务器登录、过期刷新、安全存储 |
| D-SKIN-1 | 3D 皮肤预览与高级皮肤管理 | 基础皮肤设置入口存在 | 3D 模型渲染、部件编辑、上传预览 | 非核心交付，渲染依赖较重 | `AccountPage.vue`、`runtime/user` 皮肤接口 | 复用模型渲染资产并确定许可 | 真实皮肤加载、编辑、上传成功 |
| D-SKIN-2 | 披风管理 | 未实现 | 披风获取/展示/切换 | 依赖账户能力与合法服务 | 账户与皮肤服务 | 账户体系扩展完成后 | 真实披风显示与切换 |
| D-WORLD-1 | 更完整的本地世界管理 | 存档列表、导入、导出、备份、数据包管理可用 | 世界重命名/复制/删除、游戏规则编辑、区块工具 UI | 当前里程碑只要求数据包与备份所需能力 | `InstanceSavesPanel.vue`、`InstanceSavesService.ts` | 稳定世界模型及冲突策略 | 真实世界操作、失败回滚、不损坏存档 |
| D-SHOT-1 | 高级截图管理 | 截图列表/删除/打开目录可用 | 相册分组、编辑、批量导出、云同步 | 非核心交付 | `InstanceScreenshotsPanel.vue` | 截图索引性能验证 | 大相册可用、导入导出真实 |
| D-UI-1 | 游戏库之外的高级个性化 | 现有 UI 2.0 与主题可用 | 布局密度、卡片样式、更多编排 | 明确禁止本阶段重做 UI | `src/frees/styles/*`、各页面 | 核心交付稳定后单独设计批次 | 深/浅色兼容、无横向溢出、可回退 |
| D-THEME-1 | 自定义背景与更多品牌主题 | 深色/浅色/系统主题可用 | 自定义背景图、主题包、导入导出 | 非必要视觉扩展 | `composables/theme.ts`、`theme` 服务 | 主题素材与许可确认 | 主题重启保持、性能可接受 |
| D-KEY-1 | 高级快捷键 | 无集中快捷键配置 | 快捷键编辑器、冲突检测、平台适配 | 非核心交付 | `App.vue`、`util/shortcut.ts` | 核心交互冻结后 | 冲突可见、重启保持、可恢复默认 |
| D-DL-1 | 非核心下载高级功能 | 取消、进度、速度、ETA、持久历史可用 | 真正跨重启断点暂停/恢复、限速、任务重排 | 底层任务接口只暴露 AbortController；无通用可重放操作描述 | `runtime/infra/plugins/task.ts`、`file-transfer/download.ts`、`downloadCenter.ts` | 为每个任务注册可重放 resume 描述并实现 Range 续传 | 暂停后重启应用可继续、哈希校验一致、不伪造暂停 |
| D-DL-2 | CurseForge 在线市场 | 记录 BLOCKED；Modrinth 可用 | 合法 CurseForge API 授权、搜索/详情/安装 | 缺少授权 API 凭据 | `MarketBrowser.vue`、`runtime/market` | 获得 CurseForge API 授权 | 真实搜索、版本、安装与许可合规 |
| D-MOD-1 | 复杂 SAT 依赖求解器 | 现有依赖诊断与安装计划可用 | 全局版本约束求解、冲突自动选择 | 明确禁止本阶段开发第二套复杂求解器 | `marketPlan.ts`、`InstanceModsPanel.vue` | 有真实冲突样本与需求 | 冲突可解释、拒绝不安全安装 |
| D-PACK-1 | 全新整合包制作平台 | 导入/导出/版本/安装可用 | 可视化编辑器、在线发布、多格式深度编辑 | 非当前范围 | `PacksPage.vue`、`ModpackService.ts` | 核心交付稳定后 | 制作、预览、发布完整闭环 |
| D-SIGNAL-1 | 公网自动信令服务 | 手动 SDP 交换、已认证 P2P、自动整合包准备可用 | 合法信令/STUN/TURN 接入与自动 SDP 交换 | 缺少授权可用的信令及中继资源；不得盗用私有接口 | `SessionManager.ts`、`packages/frees-craft/src/game/session.ts` | 获得合法信令/TURN 配额与运维方案 | 跨公网两台真实设备自动连接；直连优先、中继回退 |
| D-HANDOFF-1 | 网络分区自动选主/无中心共识 | 正常停服→快照→签名移交→新主机启动闭环已有自动 P2P 版本 | 分区检测、自动夺权、JVM 实时迁移、无感切换 | 需要分布式共识与故障注入验证；当前明确延期 | `host.ts`、`hostAuthority.ts`、`FreesCraftService.ts` | 完成形式化安全评审与多机故障测试 | 旧主机停止写入可证明；任期不重放；权威数据可恢复 |
| D-STORAGE-1 | 复杂存储分析平台 | 真实目录统计、安全/共享/用户/权威分类与安全清理可用 | 按引用图精确回收 Assets/Libraries、安装残留深度分析 | 当前优先安全清理，不做复杂平台 | `storageUsage.ts`、`StoragePage.vue`、`FreesCraftService.ts` | 内容寻址引用图完整建模 | 误删为零、共享资源引用校验 |
| D-PERF-1 | 不影响交付的性能优化 | 现有构建/页面可用 | 启动、首屏、长列表虚拟化、包扫描并行化 | 非当前交付必要条件 | `App.vue`、`InstancesPage.vue`、manifest 扫描 | 有真实性能基线 | 有量化前后对比且不回归安全 |
| D-MAC-1 | 全平台自动更新安装 | Windows NSIS 静默安装；macOS/Linux 校验后手动安装 | macOS 商业签名自动安装、Linux AppImage 原子替换 | 无商业代码签名证书；不关闭 Gatekeeper | `FreesUpdateService.ts`、`pluginAutoUpdate.ts`、`release.yml` | 获得商业签名与公证条件 | 自动安装+重启在真实设备通过 |
| D-XPLAT-1 | 非必要跨平台功能扩展 | Windows x64、macOS ARM64 为主 | Windows ARM64、Linux ARM64 实机验收等 | 缺少实机与测试设备 | `electron-builder.config.ts`、`release.yml` | 具备实机 | 真实安装启动验收 |
| D-LOG-1 | 高级日志分析/云诊断 | 本地脱敏诊断、复制导出可用 | 自动根因、远程诊断、崩溃聚类 | 非核心交付且涉及隐私 | `gameDiagnostics.ts`、`GameLogDiagnostics.vue` | 隐私与授权方案确定 | 用户明确授权、脱敏可审计 |

## 未完成但属于当前里程碑、因外部条件阻塞的项

| 任务 | 状态 | 阻塞条件 | 已完成的准备工作 |
|---|---|---|---|
| 正式公开发行 `v0.1.0-alpha.11` | BLOCKED | GitHub 仓库未配置 `FREES_UPDATE_SIGNING_KEY`；本地环境同样不存在该密钥 | `release.yml` 已要求签名，发布前校验版本与不可覆盖；本批未生成正式 Release |
| 自动信令真实跨公网连接 | BLOCKED | 无合法授权的信令/STUN/TURN 资源；无第二台跨网络真实设备 | 手动 SDP 仍可用；自动整合包准备与 P2P 移交已接入 |
| 真实游戏与多机最终验收 | BLOCKED | 本次会话按要求停止，未启动真实游戏/第二设备 | 类型检查、单元测试、静态检查已完成 |
| 数据包启用状态的游戏内验证 | BLOCKED | 需真实世界与游戏版本；本次未启动游戏 | level.dat 原子写入、备份恢复、运行中拒改与单元测试已完成 |
| macOS/Windows 真实安装包构建验收 | BLOCKED | 本次未触发 Release 构建；无签名 Secret | 工作流与产物命名已核对，更新资产选择有测试 |
