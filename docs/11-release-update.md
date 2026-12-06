# 发布、打包与签名更新

本文件记录 Frees Craft 的可复现构建、无商业证书分发、公开仓库发布和更新校验流程。

## 目标平台

| 平台 | 构建物 | 签名 |
| --- | --- | --- |
| Windows x64 | NSIS 安装器、portable EXE | 无商业证书；不关闭 Defender |
| macOS ARM64 / x64 | DMG、ZIP | 无 Developer ID、未公证（`identity: null`） |
| Linux x64 / arm64 | AppImage | 无商业证书 |

构建入口为 `upstream/xmcl/xmcl-electron-app` 的 electron-builder 配置；未签名手动分发可用于 Alpha；macOS 原生自动安装按框架要求另行验证应用签名，不把 Ed25519 清单签名等同于 Apple 应用签名。

## 本地打包

```bash
cd upstream/xmcl
pnpm install --frozen-lockfile
pnpm run --prefix xmcl-keystone-ui build
RELEASE=true NODE_ENV=production pnpm run --prefix xmcl-electron-app build
```

产物在 `upstream/xmcl/xmcl-electron-app/build/output/`。`build.ts` 会为每个非 `.blockmap` 资产写 `.sha256`。macOS 无签名应用首次打开需要用户在系统设置中手动允许；不要关闭 Gatekeeper 或 SIP。

## 自动发布工作流

`.github/workflows/release.yml`：

1. 矩阵构建 Windows x64、macOS ARM64+x64、Linux x64+arm64。macOS 使用 `macos-15` 并断言 `uname -m=arm64`；标签架构以 [GitHub 官方运行器表](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) 为依据，交叉产物仍需对应实机验收。
2. 合并资产，生成签名 `update-manifest.json` 与 `SHA256SUMS`。
3. 用 GitHub CLI 创建公开 release（禁止覆盖已发布版本，Alpha 为 prerelease），上传全部资产。

触发方式：推送 `v*` 标签，或在 Actions 中手动运行并填写版本号（默认读取 `VERSION`）。

## 更新签名密钥

- 仓库内只提交公钥 `tools/release/update-public-key.txt`，应用内固定公钥位于
  `upstream/xmcl/packages/frees-craft/src/update.ts`。
- 私钥不得进入仓库、构建产物、日志或 release 资产。
- 本机生成的私钥默认保存在 `~/.frees-craft/update-signing-key.txt`（0600，仓库外）。
- 在仓库 Secrets 中配置 `FREES_UPDATE_SIGNING_KEY`（base64 PKCS8 或 32 字节 Ed25519 seed）。
  该操作需要用户明确授权，例如：

```bash
gh secret set FREES_UPDATE_SIGNING_KEY --repo Frees-Ling/frees-craft \
  < ~/.frees-craft/update-signing-key.txt
```

生成新密钥对：

```bash
node tools/release/keygen.mjs
```

## 更新清单格式

```json
{
  "payload": {
    "schemaVersion": 1,
    "product": "frees-craft",
    "version": "0.1.0-alpha.3",
    "channel": "prerelease",
    "generatedAt": "2026-12-07T00:00:00.000Z",
    "assets": [{ "name": "frees-craft-0.1.0-alpha.3-mac-arm64.dmg", "bytes": 123, "sha256": "…" }]
  },
  "signature": "base64url Ed25519"
}
```

签名域为 `frees-craft-update-manifest-v1\n` + 规范 JSON。应用使用固定公钥验签，拒绝未知产品、非法版本、非法资产名和签名不符的清单。

## 公开更新与可选访问令牌

默认匿名访问 GitHub Releases 及 `browser_download_url`，普通用户不需要 PAT。
只在用户明确填入可选令牌时用于对应请求；历史保存令牌不会自动使用，可在高级设置清除。
应用首先验证固定 Ed25519 公钥签名及 Release tag 与清单版本一致，再下载并校验 SHA-256/字节数。
网络请求限制为可信 GitHub HTTPS 地址；清单和资产均有读取大小限制。
当前下载后为用户打开经校验的安装包，原生静默安装/重启和安全写入门禁仍待后续实现与实测。

`VERSION` 是版本权威：`node tools/release/check-version.mjs --write` 同步包元数据。
工作流在构建前拒绝 tag/输入版本不一致与已有 Release；发布不使用 `--clobber`，预发布设置 `--prerelease --latest=false`。
不要重新生成密钥替代现有信任链；`FREES_UPDATE_SIGNING_KEY` 缺失时签名发布会明确失败，其他开发可继续。

## 校验

```bash
node tools/release/verify-update.mjs dist/update-manifest.json
shasum -a 256 -c dist/SHA256SUMS
```

CI 在发布前执行同样的验签；篡改版本或资产名会让工作流失败。
