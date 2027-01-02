# 应用更新（Tauri Updater）

应用更新使用 Tauri 2 官方 `tauri-plugin-updater`，不再由前端直接请求 GitHub Releases API。
前端只负责检查、展示进度和触发安装；下载、签名校验与安装都由 Rust 侧完成。

## 配置位置

- `src-tauri/Cargo.toml`：`tauri-plugin-updater`
- `src-tauri/src/lib.rs`：注册 `tauri_plugin_updater::Builder::new().build()`
- `src-tauri/capabilities/default.json`：`updater:default`
- `src-tauri/tauri.conf.json`：
  - `bundle.createUpdaterArtifacts: true`：构建时生成更新包签名（NSIS 为 `*-setup.exe.sig`）
  - `plugins.updater.pubkey`：更新公钥（可公开）
  - `plugins.updater.endpoints`：`https://github.com/Eververdants/ETBSaveManager/releases/latest/download/latest.json`
  - `plugins.updater.windows.installMode: "passive"`：静默安装并显示进度窗
- 前端：`src/services/updateService.ts` + `src/hooks/useAppUpdate.ts`，页面入口在设置页和关于页

## 签名密钥

更新必须签名，私钥只保存在本地和 GitHub Secrets，**绝不能提交到仓库**。

生成密钥（在仓库根目录）：

```powershell
pnpm tauri signer generate -w "$env:USERPROFILE\.tauri\etbsavemanager.key" --ci
```

- 公钥：`etbsavemanager.key.pub` 的内容，已写入 `tauri.conf.json` 的 `plugins.updater.pubkey`
- 私钥：`etbsavemanager.key`，用于构建签名

GitHub 仓库只需要配置一个 Actions Secret：

| Secret                      | 值                 |
| --------------------------- | ------------------ |
| `TAURI_SIGNING_PRIVATE_KEY` | 私钥文件的完整内容 |

当前密钥没有密码，不需要创建 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`；workflow 中该 secret 未设置时展开为空字符串，Tauri 会按无密码密钥处理。如果以后给私钥设置了密码，再补上这个 secret。

本地执行 `pnpm tauri build` 前也需要设置环境变量：

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\etbsavemanager.key" -Raw
pnpm tauri build
```

> 私钥丢失后，已经安装旧版本的用户将无法收到后续自动更新，请务必备份。

## 发布流程

1. `release.yml` 的 `build` 任务在三个架构（x64 / x86 / arm64）上带签名私钥构建，
   生成 `*-setup.exe` 与 `*-setup.exe.sig`，并一起作为 artifact 上传。
2. `publish` 任务下载 artifact 后运行 `scripts/generate-updater-manifest.mjs`，
   把三个安装包及签名汇总成 `latest.json`：

   ```json
   {
     "version": "3.5.0",
     "notes": "Release notes: https://github.com/.../releases/tag/v3.5.0",
     "pub_date": "2027-01-01T00:00:00.000Z",
     "platforms": {
       "windows-x86_64": { "signature": "...", "url": "https://github.com/.../ETB.Save.Manager_3.5.0_x64-setup.exe" },
       "windows-i686": { "signature": "...", "url": "https://github.com/.../ETB.Save.Manager_3.5.0_x86-setup.exe" },
       "windows-aarch64": { "signature": "...", "url": "https://github.com/.../ETB.Save.Manager_3.5.0_arm64-setup.exe" }
     }
   }
   ```

3. 发布任务把 `*-setup.exe`、`*-setup.exe.sig` 和 `latest.json` 一起上传到 GitHub Release。

客户端通过 `releases/latest/download/latest.json` 获取更新清单。该地址只指向最新正式版，
预发布版本（`mark_prerelease: true`）不会进入自动更新通道。

## 运行时行为

1. 设置页打开时按 24 小时节流自动检查；关于页/设置页可手动检查
2. 发现新版本后显示“下载并安装”
3. 下载过程中显示百分比进度；下载完成后逐块校验签名
4. Windows 上插件退出当前应用，启动 NSIS 安装器（passive 模式）静默覆盖安装并自动重启新版本
