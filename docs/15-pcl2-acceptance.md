# Frees Craft：启动器主流程验收与 PCL 对照

2026-12-17，Mac ARM64，工作树基线 `81db23c`。本页记录**检查过什么**，不是产品发布声明。版本以根目录 VERSION 和实际构建为准。

## 如何理解“对标”

按“选实例 → 安装依赖 → 启动 → 管理资源和存档 → 更新”逐项比较可观察行为，不移植 PCL 代码或素材。PCL 的公开版本之间有差异，不能将不同时期的功能叠加成当下承诺。

| 用户要做的事 | 官方历史参照 | Frees Craft 的入口与当前边界 |
|---|---|---|
| 切换游戏版本或加载器 | [PCL 2.14.0.0](https://github.com/Meloong-Git/PCL/releases/tag/2.14.0.0) | 游戏库 → 新建或实例详情；创建向导和后端加载器重验分别负责选择与约束。未逐一实装并启动所有组合，也没有证明换版本后能自动替换所有模组。 |
| 选择 Java、查看启动失败原因 | [PCL 2.14.0.0](https://github.com/Meloong-Git/PCL/releases/tag/2.14.0.0) | Java 管理、默认游戏设置、实例详情；分别检查固定路径与自动选择、运行记录与输出。虚拟供应商响应不能证明所有镜像现在可用。 |
| 取消、重试、判断是否真正完成 | [PCL 2.14.0.0](https://github.com/Meloong-Git/PCL/releases/tag/2.14.0.0) | 源码已接入全局启动准备栏，按操作 ID 请求取消，等待当前步骤结束，不中止共享下载。进入创建进程阶段后不能撤销；运行中的游戏可请求结束。隔离 Electron 中已在 IPC 模拟等待时跨页点取消，未实测真实游戏启动中取消，不等同于全程按 Esc 取消启动，不将前者写成后者。跨重启恢复每种下载仍非验收项。 |
| 安装与更新模组、资源和光影 | [PCL 2.13.1.1](https://github.com/Meloong-Git/PCL/releases/tag/2.13.1.1) | 模组市场、资源中心、实例详情分别检查项目版本与加载器、实例选择、配置写回。搜索命中并不等于有兼容文件；未取得的 CurseForge 在线凭据不算已接入。 |
| 整合包互通 | [PCL 2.14.0.0](https://github.com/Meloong-Git/PCL/releases/tag/2.14.0.0) | 整合包 → 导入预览、目录导入、MRPACK 导出；实际大型整合包未参与本轮，不宣称所有第三方私有格式往返无损。 |
| 获取游戏本体 | [PCL 2.99.0.0](https://github.com/Meloong-Git/PCL/releases/tag/2.99.0.0) | 这一版 PCL 已公告不再提供 MC 下载。以现有项目的授权和用户合法资源为边界，不捆绑游戏文件或凭据。 |

## 本轮可复核证据

从仓库根进入 `upstream/xmcl`，使用已有工具链，避免在已有依赖上执行无关的重新安装：

```sh
node_modules/.bin/vitest run --maxWorkers=2 xmcl-keystone-ui/src/frees/composables xmcl-runtime/instance/safeSaveImport.test.ts xmcl-runtime/instance/InstanceModsService.toggle.test.ts xmcl-runtime/instance/InstanceService.delete.test.ts xmcl-runtime/instance/InstanceService.restore.test.ts xmcl-runtime/launch/LaunchHistoryStore.test.ts xmcl-runtime/launch/LaunchService.java.test.ts xmcl-runtime/launch/LaunchService.output.test.ts xmcl-runtime/frees/gameLaunchJava.test.ts xmcl-runtime/frees/gameLaunchUser.test.ts xmcl-runtime/frees/FreesUpdateService.test.ts xmcl-runtime/frees/updateChannel.test.ts xmcl-runtime/util/server.test.ts packages/file-transfer/download.test.ts packages/installer/installManifest.test.ts packages/installer/loaderProfile.test.ts packages/file-transfer/file_handler.test.ts xmcl-runtime/frees/packTransaction.test.ts xmcl-runtime/infra/zip_manager.test.ts xmcl-runtime/install/InstallCoordinator.java.test.ts xmcl-runtime-api/src/util/java.test.ts
(cd xmcl-keystone-ui && node_modules/.bin/vue-tsc --noEmit --project ./tsconfig.json)
```

- 13:28 上海时间，以上测试快照 **38 个文件，334 例通过**。同一分支仍有并行开发，最终集成数字以 PROGRESS.md 为准。Vue 类型检查在资源页修改后退出 0。本机 Node 提示没有给 localStorage 指定文件，未使用真实用户浏览器存储。
- 使用临时目录验证导入世界同名保留、嵌套维度、异常清理、模组切换回滚；下载分段和端口使用回环或本地合成数据。更新测试对网络和签名边界使用测试替身，不等于已在真实客户端完成新版本替换。
- 交叉评审关注：重启时仅凭下载记录不足以确认更新可信，安装前还需核签、核版本、平台和文件内容；安装子进程创建失败不能使启动器退出；本机回调只应在回环地址监听。检查下载时，网络失败与磁盘写入失败不应混作可续传错误。
- 资源页为本报告作者参与实施，不能视为自己的独立审核。新增 resourceScope.test.ts 覆盖选择、切换、迟到结果和配置读取错误；应由集成或界面组交叉复核。资源页单测不能代替实际图形操作。

## 交付前手动检查

1. 在隔离配置中创建两个可丢弃实例 A 与 B，使用不同的资源包。打开资源中心、切换实例和模组/光影标签，确认列表、报错、过滤条件不会串页。用资源页带 instance 查询参数的链接切换同一路由，核对目标而非默认首项。
2. 在 A 操作进行中确认选择器不会改到 B。用临时目录验证写配置后再删旧包；不可读的光影配置不得被视为不存在。导入同名世界，核对原目录保持不变。
3. 在 Windows x64 与 macOS ARM64 各用全新安装和升级安装验证：选择授权账号、Java、原版及各声明支持的加载器，查看日志、退出、重新打开、检查更新并核对配置与存档；对没有实测的平台保留未验证状态。
4. 私人世界用两台独立设备、不同网络做邀请、整合包同步、进入世界、存档、托管移交和断网恢复。本机双客户端或模拟传输不证明跨公网可达。未实际完成以上检查前，不声明与 PCL 功能完全等价或全平台可发行。
