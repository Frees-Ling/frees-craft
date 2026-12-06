# Frees Craft V1.1 — 设计与持续开发增量包

此包针对已经存在的私有仓库 Frees-Ling/frees-craft。不要覆盖仓库已有 CLAUDE.md、AGENTS.md、PROGRESS.md、源码、docs 或锁文件。把本目录的内容作为一个整体复制到仓库 `design/v1.1/`（或同等未占用目录），然后在仓库根目录启动已有 Claude Code / DeepSeek Flash 配置。

- `PROMPT.md`：直接交给 Claude Code 的持续开发主指令。包含当前 D0–D2 恢复点、优先实现/集中测试策略、D2–D7 路线、产品不变量、UI 绑定规则、恢复指令。
- `UI-SPEC.md`：设计 token、页面、组件、状态机、权限与 UI 验收。
- `ui/preview.html`：在本地浏览器打开的可点击原型，必须保留相邻 `assets/` 目录；仅设计演示，不运行 Minecraft。
- `ui/assets/`：原创 SVG 品牌 logo、38 个图标、3 幅世界矢量插画。
- `ui/screenshots/`：原型截图，用于快速预览。

操作示例（将本包解压在 Downloads；替换真实仓库路径）：

```sh
cd /path/to/frees-craft
mkdir -p design/v1.1
cp -R ~/Downloads/Frees-Craft-V1.1/. design/v1.1/
# macOS 预览：open design/v1.1/ui/preview.html
# 先确认现有 Claude Code DeepSeek 环境变量已经设置，再启动：
claude
```

向 Claude Code 输入：`读取 design/v1.1/PROMPT.md 和 UI-SPEC.md，结合现有 CLAUDE.md、AGENTS.md、PROGRESS.md 与实际仓库，从第一个未完成任务开始持续实现。`

建议让代理在现有 CLAUDE.md 添加引用，不替换原文件；后续新会话使用 PROMPT.md 末尾恢复指令。此包不修改远程仓库，不包含新的游戏功能源码，也不承诺代理在额度用尽或会话关闭后仍持续运行。
