# 07 上游与参考实现（2026-12-07 公开资料核验）

优先复用 XMCL；以下为候选，不是已集成依赖。实际开发时必须固定 commit，核对 LICENSE、API、维护状态及服务授权，再决定引入或仅研究设计。不要直接拼接整个项目。

- XMCL：https://github.com/Voxelum/x-minecraft-launcher — 仓库标示 MIT，含 @xmcl 核心库。保留上游版权与许可。
- XMCL P2P 协议：https://xmcl.app/zh/protocol/p2p — WebRTC / TCP 桥接参考。
- XMCL P2P 指南：https://xmcl.app/en/guide/p2p — 私人跨网络 LAN、离线 profile 与独立名字。
- XMCL 官方联机服务变更：https://www.xmcl.app/en/blog/posts/p2p-multiplayer-reborn — 官方 Web 账户是联机信令与 TURN 独立鉴权；不等同 Minecraft 正版验证，不可擅用官方生产凭据。
- XMCL Web API：https://github.com/Voxelum/xmcl-web-api — 可研究协议；部署自己的 Worker 不符合当前零自建服务约束。
- AutoModpack：https://github.com/Skidamek/AutoModpack — 服务端发布与客户端同步参考；实际许可证和兼容性待审计。
- packwiz：https://github.com/packwiz/packwiz — 整合包元数据及标准导出参考。
- Modrinth API：https://docs.modrinth.com/api/ — 查询文件来源、哈希和依赖；另核查 mrpack 格式规范与目标启动器支持。
- Syncthing：https://github.com/syncthing/syncthing — 设备信任与增量文件传输参考；不直接同步运行中的 world。
- restic：https://github.com/restic/restic — 快照、去重、恢复参考。
- EasyTier：https://github.com/EasyTier/EasyTier — 备用虚拟网络评估；不要求用户安装 VPN；引入前核查许可证和公共节点服务条款。
- SharedWorld：https://github.com/pmarinroig/sharedworld；Nomad：https://github.com/WalnutIcecream/Nomad；McServer：https://github.com/NagusameCS/McServer；mcsync：https://github.com/n1ji/mcsync — 前期讨论中的参考候选，尚未在本次包中审计其代码、协议或可用性。不可依赖假设特性。
- Minecraft server.properties：https://minecraft.wiki/w/Server.properties — offline/online mode 与规则映射参考。
- DeepSeek Claude Code：https://api-docs.deepseek.com/zh-cn/quick_start/agent_integrations/claude_code/ — 接入配置与模型名；API 使用可能计费，模型/配置变化以官方最新说明为准。

D0 必须创建实际依赖决策记录，包括使用方式（链接/依赖/参考）、许可证/commit、所需许可、测试结果、可替代方案。没有许可的第三方代码或服务不得作为正式依赖。
