# V1.7 alpha.7 本批验证记录

日期：2026-12-07（Asia/Shanghai）。项目保持 ACTIVE；本记录仅覆盖本批范围。
环境：macOS ARM64，Node v26.10.0，pnpm 11.10.0；vendored XMCL 0.75.0/MIT 固定提交与远端 HEAD 相同。未重装全量依赖，未制作大型安装包。

## Core

- `pnpm test`：18 files / 74 tests passed，58.60s。包含身份、房间、网关、快照、租约与 task-feed 回归；网络测试中回环/双进程不等于跨公网真机。
- `pnpm exec tsc --noEmit`：通过。
- `pnpm exec vitest run tools/task-feed.test.ts`：6 tests passed；覆盖仅活动轮询、完成事件竞争、过期初始检查、错误显示与未知总量/脱敏。

## Runtime 与安全增量

```sh
pnpm --dir upstream/xmcl exec vitest run \
  xmcl-runtime/frees xmcl-keystone-ui/src/frees/composables \
  xmcl-runtime/instance/safeSaveExport.test.ts \
  xmcl-runtime/instance/InstanceService.edit.test.ts \
  xmcl-electron-app/main/pluginFreesCapabilities.test.ts \
  xmcl-runtime/user/pluginOfficialUserApi.test.ts
```

结果：13 files / 54 tests passed。测试涉及真实临时文件的更新流取消、大小限制、SHA-256 失败与旧文件保留；实例改名原子拒绝；存档越界/链接/覆盖拒绝、真实 ZIP 根 level.dat/region 条目；账户选择/令牌/房间固定身份；动态加载器目录；设置继承及序列化；普通整合包运行环境补齐；本地日志规则与脱敏。

- `pnpm --prefix upstream/xmcl/xmcl-runtime check`：通过。
- `pnpm --prefix upstream/xmcl/xmcl-electron-app check`：主进程/preload 类型检查通过。
- 停止本批开发主进程且确认无活动任务后，`pnpm --prefix upstream/xmcl/xmcl-electron-app compile`：通过（保留现有原生模块）；随后重新启动 dev 主进程恢复正确开发 bundle。
- `xmcl-runtime-api check`：本批全工作区类型检查时通过。
- 相关新增 helper/UI 的 scoped oxlint：0 warnings / 0 errors。

## Renderer 与真实 Electron

- `pnpm --prefix upstream/xmcl/xmcl-keystone-ui check`：通过。
- `pnpm --prefix upstream/xmcl/xmcl-keystone-ui build`：通过，verify-bundle 27→29 chunks（功能增补后），无 orphan init helpers。
- 使用仓库要求的 Chrome DevTools CLI 驱动真实 Electron `http://localhost:3000/index.html`，不以静态 HTML 冒充运行集成。
- Java：点击“扫描本机”，显示完成并列出真实 Java；打开供应商目录进入真实加载。未在此批实际安装新 Java，不宣称 ARM64 Java 原生运行已验收。
- 普通整合包：Modrinth 真实 HTTP 返回 12 项及总数，搜索结果、图标、长描述均正常。在线完整大型包安装和实际 PCL/HMCL 导入仍待验证。
- 匿名更新：无 PAT 点击检查，真实返回当前没有公开 Release；当前版本从错误的 Electron 43.8.1 修正为 0.1.0-alpha.7，并有回归测试。未配置签名 Secret，不宣称真实升级成功。
- 账户：无保存账户的空态正常；未配置获授权 Microsoft client ID 时明确禁用登录，无上游客户端 ID 回退。未发起真实登录/皮肤上传。
- 实例设置：创建唯一临时实例 `Frees V17 Settings Probe`，在真实 UI 保存最小/最大内存 512/1536 MB；重载后仍为 manual、512/1536。经服务清理本批临时实例，实例数量恢复 4。
- 该实验发现路由参数非响应式导致旧实例引用，以及上游重名保存清空名称：已修复并复测；短暂受到测试影响的原有 `Frees 1.20.11` 已恢复显示名 `Frees 1.20.1` 和继承内存，核对了持久化 JSON。未改动其世界目录。
- 存档/截图：真实 IPC 面板加载与空态已检查，无假数据；未对已有世界执行导入/恢复/备份或删除。真实 ZIP 导出在隔离临时目录的集成测试中验证。
- 404：Frees 品牌错误页正常；无旧 XMCL 主 UI 回退。
- 深浅主题截图已检查；测试结束恢复原深色偏好。默认实际窗口 1200×720 无横向溢出；960×640 与 1920×1080 采用真实 Electron renderer 的桌面 viewport emulation 检查，无横向溢出。CLI 原生 resize 因 Electron 不支持 Browser.getWindowForTarget 失败，因此不将模拟视口冒称实体窗口尺寸验收。
- 网络记录发现 index.html 遗留 `http://launcher/flights` 请求404；已删除该无效脚本并添加启动回归断言，初始化背景也遵循深浅/系统偏好。
- 重启后的主进程日志中无 AgentControl/MCP listening、Flights、Telemetry 启动；共享 AI/遥测依赖清理仍有 DEFER，见 12-runtime-scope。

本机临时截图：`/tmp/frees-craft-v17-{java-dark,packs-dark,accounts,downloads-1200,downloads-viewport-960,downloads-light,instance-screenshots-empty,not-found}.png`。截图不入 Git，不保证跨会话保留。

## 真实 Minecraft 回归

通过 Frees Craft 首页启动缓存的原版 1.20.1：真实 Java PID 69474，游戏窗口标题 Minecraft 1.20.1，截图可见主菜单，LWJGL/声音引擎/材质 atlas 初始化完成。截图 `/tmp/frees-craft-v17-minecraft-1.20.1.png`。这是 GUI 客户端，不是模拟/TCP 回显。

离线运行日志包含无法取得官方 profile key pair 的非致命错误；实际仍到达主菜单。没有进入或更改玩家世界。测试后仅终止本批启动的 PID，进程已退出。尚未验证新增加载器实际游戏启动、Microsoft 正版模式及多成员跨网络世界。

## 版本、CI 与发行

- `node tools/release/check-version.mjs` / `--expect v0.1.0-alpha.7`：通过；错误旧版本被拒绝。
- 3 份工作流经 YAML 解析通过；分层 CI 不将根测试当作完整桌面验收。
- Release 改为不可覆盖既有版本、版本预检、Alpha prerelease；macOS 使用官方表支持的 macos-15 ARM64 并在运行时断言架构。交叉产物仍待实机。
- `gh secret list` 未发现 `FREES_UPDATE_SIGNING_KEY`；`gh release list` 为空。因此本批不发布无签名 Release，不生成替代信任密钥；代码推送与开发 CI 不受阻。
- 软件签名 Secret、合法 Microsoft public-client 配置、第二台真实跨网络设备、Windows x64 实机仍为外部条件。所有剩余功能/验收见 FEATURE-MATRIX 与 PROGRESS。

## alpha.8 增量：运行管理与全局默认

- alpha.7 commit `69c97a23e7fe69c8a0eb14223bfbed907f240723` 已推送；[Core CI 47711105369](https://github.com/Frees-Ling/frees-craft/actions/runs/47711105369) 与 [Desktop checks 47711105314](https://github.com/Frees-Ling/frees-craft/actions/runs/47711105314) 全部 success，后者 Runtime/Renderer/Electron/秘密扫描均通过。
- 运行管理页沿用 LaunchService 进程跟踪与事件，排除 server。停止操作核对 PID、launchId、实例路径，Runtime 原子核对预期 launchId 和 client side，再发送信号；不把结束客户端等同于安全保存单人世界。
- 新增默认游戏设置通过 Settings.globalJavaSetting/globalInstanceSetting 真实写入；验证全表单后写入，保留表单外 Java/环境/高级配置，部分提交失败准确提示重新载入。实例独立覆盖优先。
- 新增 3 files / 11 tests；合并既有安全增量为 16 files / 65 tests passed。覆盖初始进程查询与 ready/exit 事件竞争、过期进程拒绝、服务端拒绝、隐藏配置保留、参数和内存校验。
- Runtime、Renderer、Electron 类型检查通过；Renderer build / verify-bundle 33 chunks 通过；新增 helper/UI scoped lint 0 warnings/errors。
- 实际 Electron 全局日志默认开关：false→true→保存→页面重载仍为 true；原内存配置未变；再次保存恢复为原 false，临时 sessionStorage 基线已清理。
- 实际先后从游戏库启动两个不同缓存原版 1.20.1 实例；PID 32223（Frees 1.20.11）、32471（Frees 1.20.1）同时就绪。通过页面确认结束 32223 后，32471 仍运行且页面保留一行；再通过页面结束 32471，最终列表为空。没有进入/改动世界，没有操作其他进程。
- 单独的早期探测 PID 29971 也经该页面结束。第一次同一事件内连点两个启动请求被库页现有 busy 防重保护只执行一个，未将其计为双客户端实测；随后逐个启动才得到上述双客户端证据。
- 临时截图：`/tmp/frees-craft-alpha8-running-two.png`、`running-one.png`、`global-settings.png`。未运行强制终止真机实验，force 的身份拒绝与页面确认由针对测试/代码检查覆盖。


## alpha.9 临时界面修复

用户截图的网格和列表菜单被 overflow 裁切，删除项并非已实现入口缺失，而是不可见；首页原来确实没有对应删除入口。改为共享 Teleport 固定浮层，按窗口范围定位，列表使用Grid固定列；首页加入实例操作和共享删除确认。

3个定位单测+6个既有实例删除安全测试通过，renderer check/build和scoped lint通过。实际Electron网格/列表/首页的删除确认均打开并取消，实例仍为4。960×640菜单7项完整可见，最后删除项 elementFromPoint命中正确；列表四行启动按钮 x 坐标一致（960视口为807）。截图 `/tmp/frees-craft-ui-{grid-menu-960,list-menu,home-menu,home-delete}.png`。只验证确认与取消，未删除任何用户实例。


## alpha.10 私人世界视觉完善与模组入口

私人世界五个标签页迁移到新tokens/组件与独立scoped样式；增加世界信息、横向状态条、紧凑规则表单，成员技术字段和包摘要收起，快照表格全宽展示，维护工具按需展开。未重写业务handler或放宽权限。深色五页真实截图、960规则无横向溢出、浅色成员页均已查看。邀请仅打开表单，不生成凭据；存档恢复、规则发布、服务端启动均未执行。临时截图 `/tmp/frees-craft-room-*-v2.png`。

主线补入本地JAR导入和打开mods目录，安装调用既有服务；3项边界测试通过（去重、取消/非法格式不调用安装、安装异常传播），合并增量18文件71测试通过；renderer类型/构建/scoped lint通过。此部分是实现与单测证据，尚未完成真实文件选择及安装验收，不标VERIFIED。
