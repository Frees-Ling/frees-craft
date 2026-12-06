# PROGRESS — 持久化开发检查点

- 目标：ACTIVE
- 日期：2026-12-07
- 当前阶段：D0 PASS（本机证据齐全；跨公网双机、TURN、真实 Minecraft 明确待 D2 实测）；D1 未开始
- 上游：`Voxelum/x-minecraft-launcher` @ `60df9b32e7197a94ac3c3ed3915da2e66bed8c05`，v0.75.0，MIT，vendored 于 `upstream/xmcl`
- 远端：https://github.com/Frees-Ling/frees-craft（private）；仅推送该私有仓库
- 当前提交：`d611d95`（D0 实现 `11dc1ea` + CI 修复 `d611d95`）
- 本包已提供：产品规范、开发代理规则、协议草案、测试矩阵、DeepSeek 配置脚本
- 已实现：D0 身份/手动 SDP/设备密钥准入/TCP 回环桥探针、单测与双进程集成测试、D0 核验文档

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

## 下一步（D1）

1. 阅读 `xmcl-runtime` 的 user/instance/launch/service 接口，确定身份与实例目录落点。
2. 复用上游 `@xmcl/installer`、`@xmcl/user`、`@xmcl/core` 启动原版客户端与独立服务端。
3. 实现房间级 `online-mode` 开关与离线 UUID；服务端登录名绑定（网关或适配器），拒绝冒用。
4. 用真实原版客户端+服务端做最小纵切测试并记录。

## 检查点模板

- 时间 / 阶段 / commit：
- 完成的代码与文档：
- 执行命令及真实结果：
- 未通过测试 / 实机缺口：
- 阻塞与处理决定：
- 下一项具体任务：
