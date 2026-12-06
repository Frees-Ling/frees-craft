# 发布、打包与签名更新

本文件记录 Frees Craft 的可复现构建、无商业证书分发、私有仓库发布和更新校验流程。

## 目标平台

| 平台 | 构建物 | 签名 |
| --- | --- | --- |
| Windows x64 | NSIS 安装器、portable EXE | 无商业证书；不关闭 Defender |
| macOS ARM64 / x64 | DMG、ZIP | 无 Developer ID、未公证（`identity: null`） |
| Linux x64 / arm64 | AppImage | 无商业证书 |

构建入口为 `upstream/xmcl/xmcl-electron-app` 的 electron-builder 配置；不接受也不要求 Apple 公证或 Windows 代码签名作为发布前提。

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

1. 矩阵构建 Windows x64、macOS ARM64+x64、Linux x64+arm64。
2. 合并资产，生成签名 `update-manifest.json` 与 `SHA256SUMS`。
3. 用 GitHub CLI 创建或更新私有 release，上传全部资产。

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

## 私有仓库与令牌

发布仓库保持私有。检查更新时：

1. 用户可在设置页填写 GitHub 只读令牌；令牌经 Electron `safeStorage` 保存，不写入配置文件、日志或发布物。
2. 主进程通过 GitHub API 读取 release 与 `update-manifest.json`，先验签再信任版本号和资产哈希。
3. 未配置令牌时私有 release 返回 404，界面提示需要授权；不会回退到公共镜像或未签名来源。
4. 下载的资产必须由用户核对 `update-manifest.json` 中的 SHA-256；任何令牌都不会出现在 release 资产中。

## 校验

```bash
node tools/release/verify-update.mjs dist/update-manifest.json
shasum -a 256 -c dist/SHA256SUMS
```

CI 在发布前执行同样的验签；篡改版本或资产名会让工作流失败。
