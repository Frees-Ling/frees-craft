# Frees Craft 桌面启动链范围（V1.7）

状态：ACTIVE。2026-12-07 源码依赖调查；真实进程重启验收单独记录在 PROGRESS。

## 实际入口与本批切换

Electron `main/definedPlugins.ts` 和 `main/definedServices.ts` 是本批实际启动与 IPC 注册边界。

| 入口 | 原副作用 | 本批处理 |
| --- | --- | --- |
| pluginAgentControl | 根据设置启动本机 MCP HTTP/stdio 控制服务 | 删除注册/import，并删除无剩余调用方的 runtime/agentControl 全模块 |
| pluginAgentProtocol、AgentService | AI provider 协议及 renderer 可调用 AI 服务 | 删除 Electron 注册/import |
| pluginAgentDocuments | 注册 AI 指令文档目录 | 删除 Electron 注册/import |
| pluginTelemetry | 注册 Azure exporter、事件收集与上传 | 删除 Electron 注册/import，infra 插件改为精确路径导入，避免 barrel 导出让 Azure 模块因副作用进入启动链；保留业务使用的遥测上下文类型，默认禁用且无 exporter |
| pluginFlights | 读取缓存并访问 XMCL/Azure 远程实验服务，携带客户端标识 | 删除 Electron 注册/import；由 pluginFreesCapabilities 注入不可变空配置，绝不读取历史 flights.json |

Renderer index.html 同时删除已无用途的 `http://launcher/flights` script 请求，避免启动404；初始化颜色跟随 Frees 深浅/系统偏好。

本批移除 5 个插件入口和 2 个服务入口，新增 1 个本地能力插件。删除 `runtime/agentControl` 共 24 个文件，6,488 行（含模块文档、专属测试）；依赖包数量与 lockfile 本批不变。正常游戏安装、Java、启动、实例和 Frees Craft 服务注册保留。

## 保留与 DEFER 依赖

- `kFlights` 仍为 network、Yggdrasil、PeerService、secret storage 等成熟服务使用，因此保留键与本地空配置；移除键会导致 DI 等待或功能回归。
- `runtime/agent` 仍被 `deskgap-app/src/{plugins,services}.ts` 使用；其 AI 包及 renderer 遗留资产需要在后续退出非产品构建目标时递归清理，不在本批破坏其类型检查。Electron 主启动不再导入或注册 AgentService。
- `main/pluginAgentDocuments.ts`、专属资产及打包配置仍形成自洽的历史依赖集合；未在本批修改打包配置，后续集中清理。该插件不再被正式入口注册。
- `@modelcontextprotocol/sdk` 在删除 AgentControl 后已无源码引用；留待统一更新依赖清单与 lockfile，避免单改 package.json 破坏 frozen-lockfile CI。
- Azure exporter 仍被上游遥测实现文件引用，但正式入口不再注册其插件。后续集中清理该实现及依赖，保留 Minecraft 运行链使用的轻量 trace/context API。
- `XmclAccountService`、`PeerService` 和上游官方信令代码仍互有依赖。本批不声称已清理所有第三方联网功能，也不声称第三方信令已获授权；Frees Craft 手动设备会话路径与该账户体系独立。

## 检查

`pluginFreesCapabilities.test.ts` 验证：无网络请求、只注册不可变空配置、禁用 runtime telemetry；正式源码注册表中没有 Agent/MCP、远程 flights 或 telemetry exporter 插件，同时保留 Java/安装/启动服务。

此测试不替代真实 Electron 重启、监听端口与网络日志检查。没有初始化 exporter 不等于已完成所有依赖移除。
