# Nexus 接入：数据、额度与下载

> 界面布局与交互见 `nexus-ui.md`。

## 数据来源

| 用途       | 端点                                                   | 计入额度                              |
| ---------- | ------------------------------------------------------ | ------------------------------------- |
| 校验密钥   | `GET /v1/users/validate.json`                          | 否（官方明确排除）                    |
| 读取目录   | `POST /v2/graphql` 的 `mods(...)`                      | GraphQL 不返回 `X-RL-*`，按独立池处理 |
| 单模组详情 | GraphQL `mod(...)` + `modFiles(...)` 同一文档一次 HTTP | 与目录同池，按模组落盘缓存 24h        |
| 下载       | `GET /v1/mods/.../download_link.json` 等               | 按 Nexus 下载接口规则                 |

目录查询一次取整库：`filter.gameDomainName = escapethebackrooms`，`count = 80`，翻页到 `totalCount` 为止。当前 127 个模组 → **2 次请求**。字段覆盖卡片与速览：`modId / name / author / version / summary / downloads / endorsements / updatedAt / updated_ts / cover / tags / page_url`。`gameId` 每进程解析一次并记忆；详情结果写到 `nexus-mod-<id>.json` 缓存 24h（带 `CACHE_VERSION`，结构变更自动失效）。

## 合规标识

按 [API Acceptable Use Policy](https://help.nexusmods.com/article/114-api-acceptable-use-policy)，所有发往 Nexus 的请求都由 Rust 客户端的 `default_headers` 统一带上：

- `Application-Name: ETB Save Manager`（跨版本固定）
- `Application-Version: <CARGO_PKG_VERSION>`（随版本号自动同步）

定义见 `src-tauri/src/nexus.rs` 的 `APPLICATION_NAME` / `APPLICATION_VERSION` / `app_headers()`，`nexus.rs` 与 `nexus_download.rs` 共用。

## 额度预算

官方限制：20,000 次 / 24 小时，用完后降为 500 次 / 小时。请求头 `X-RL-Daily-Remaining`、`X-RL-Hourly-Remaining` 会回传实时余量，已解析并落盘。

| 行为                                 | 请求数          |
| ------------------------------------ | --------------- |
| 首次进入 / 缓存超过 24h              | 2               |
| 手动刷新                             | 2，且 60 秒冷却 |
| 标题栏搜索、排序、切换语言、收藏筛选 | 0（全部本地）   |
| 保存 / 校验密钥                      | 0               |

即使每小时都点一次刷新，一天也只有 48 次，占额度的 0.24%；常态是 2 次/天。

## 代码里的四道闸（`src-tauri/src/nexus.rs`）

1. `CACHE_TTL_SECS = 24h`：目录落盘，过期前不发请求。
2. `REFRESH_COOLDOWN_SECS = 60`：手动刷新在冷却期内直接返回缓存并标记 `throttled`。
3. `DAILY_SAFETY_FLOOR = 500`：回传余量低于此值时拒绝刷新，返回 `nexus-quota-low`。
4. `FETCH_GUARD`：单飞锁，窗口重复点击只产生一次拉取。

`decide_fetch()` 是纯函数，`cargo test --lib nexus::tests` 可单独跑。

## 密钥

- 存放：`%APPDATA%\com.admin.etbsavemanager\nexus-api.json`（Tauri app data 目录）。
- 只在 Rust 进程里使用；前端 `nexus_key_status` 只能拿到末 4 位与账号名。
- 不在仓库内，`.gitignore` 忽略 `nexus-api.json`；更换/清除入口在模组页右上角钥匙图标。
- 轮换：Nexus → Account → API Access → 删除旧 key → 生成新 key → 粘进应用。泄露时先在网站撤销。

## 类型筛选

Nexus 的 `category` 对这个游戏只有一个值（Miscellaneous），真正区分类型的是 `tags`（Gameplay / Quality of Life / User Interface / Translation…）。

- 目录查询同时取 `tags { name }`，不额外消耗额度。
- 缓存存英文原名作为筛选键；显示时经 `src/utils/nexus/tags.ts` 映射到 `mods.nexus.tags.*`，未映射的新标签直接显示英文。
- 选中的标签同时作用于主网格和标题栏搜索；刷新后标签不存在时自动回到「全部」。

## 下载与安装边界（`src-tauri/src/nexus_download.rs` + `mod_install.rs`）

`nexus_download.rs` 只负责下载与进度事件（`nexus-download-progress`），不安装文件；三条路线都在应用内：

1. **Premium / 作者允许直链**：v1 `download_link.json` → CDN 直链下载（`startNexusDownload`）。
2. **免费账号 nxm**：内嵌 WebView 打开 Nexus 文件页，捕获 `nxm://` 里的 `key` + `expires` 换取 CDN 直链。
3. **免费账号手动下载**：内嵌 WebView 发起下载，目标目录重定向到 `Downloads/ETB Mods`；内嵌页保留并持久化登录 Cookie，可查询 `nexus_embed_login_state`。

安装由 `src-tauri/src/mod_install.rs` 负责：`plan_mod_install` 检查压缩包结构、加载器前置与冲突并给出安装计划，`apply_mod_install` 暂存/备份后写入游戏目录并记录清单，`uninstall_mod` 按清单卸载。前端桥接在 `src/services/mods/modInstallService.ts`，安装 UI 为 `src/components/mods/ModInstallSheet.tsx`。

## 涉及文件（数据/服务侧）

- `src-tauri/src/nexus.rs` — 目录拉取、缓存、额度闸门、密钥读写、单模组详情缓存
- `src-tauri/src/nexus_download.rs` — 直链 / nxm / 内嵌 WebView 下载与进度事件
- `src-tauri/src/mod_install.rs` — 安装计划、应用、卸载；`mods.rs` — 游戏目录与 UE4SS
- `src/services/mods/nexusService.ts` — 前端桥接与错误码映射
- `src/services/mods/modService.ts` — 游戏目录校验/探测
- `src/services/mods/modInstallService.ts` — 安装/卸载桥接与错误码映射
- `src/stores/nexusStore.ts` — 模组库与标题栏搜索共用状态（目录、查询词、标签、排序、收藏）
- `src/stores/downloadStore.ts` — 下载队列 + 进度事件监听
- `src/utils/nexus/catalog.ts` — 本地筛选、排序、标签计数与主标签选择
- `src/utils/nexus/detail.ts` — 文件排序/本体选择、大小格式化、`?tab=files` 链接
- `src/utils/nexus/tags.ts` — Nexus 标签 → i18n key 映射
