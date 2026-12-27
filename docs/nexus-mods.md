# Nexus 接入

模组页不再内置 UE4SS / Nightmare Save Unlocker 两张固定卡片，改为直接展示 Nexus 上
Escape the Backrooms 的模组库（两者都在库里：`UE4SS fork for Escape the Backrooms` 为
mod 138，`Nightmare Save Unlocker` 为 mod 214）。

## 数据来源

| 用途     | 端点                              | 计入额度                              |
| -------- | --------------------------------- | ------------------------------------- |
| 校验密钥 | `GET /v1/users/validate.json`     | 否（官方明确排除）                    |
| 读取目录 | `POST /v2/graphql` 的 `mods(...)` | GraphQL 不返回 `X-RL-*`，按独立池处理 |

目录查询一次取整库：`filter.gameDomainName = escapethebackrooms`，`count = 80`，翻页到
`totalCount` 为止。当前 127 个模组 → **2 次请求**。字段只用卡片需要的那些
（`modId / name / author / downloads / updatedAt / thumbnailLargeUrl`）。

## 额度预算

官方限制：20,000 次 / 24 小时，用完后降为 500 次 / 小时。请求头
`X-RL-Daily-Remaining`、`X-RL-Hourly-Remaining` 会回传实时余量，已解析并落盘。

本应用的请求模型：

| 行为                                   | 请求数          |
| -------------------------------------- | --------------- |
| 首次进入 / 缓存超过 24h                | 2               |
| 手动刷新                               | 2，且 60 秒冷却 |
| 标题栏搜索、排序、切换语言、开关密钥栏 | 0（全部本地）   |
| 保存 / 校验密钥                        | 0               |

即使每小时都点一次刷新，一天也只有 48 次，占额度的 0.24%。实际常态是 2 次/天。

## 代码里的四道闸

`src-tauri/src/nexus.rs`：

1. `CACHE_TTL_SECS = 24h`：目录落盘，过期前不发请求。
2. `REFRESH_COOLDOWN_SECS = 60`：手动刷新在冷却期内直接返回缓存并标记 `throttled`。
3. `DAILY_SAFETY_FLOOR = 500`：回传余量低于此值时拒绝刷新，返回 `nexus-quota-low`。
4. `FETCH_GUARD`：单飞锁，窗口重复点击只会产生一次拉取。

`decide_fetch()` 是纯函数，六个单测覆盖了「强制刷新绕过新鲜缓存」「冷却内节流」「余量不足」
等边界，`cargo test --lib nexus::tests` 可单独跑。

缓存带 `CACHE_VERSION`，结构变更时旧缓存自动失效并重拉，避免出现「有键无值」的半个对象。

## 密钥

- 存放：`%APPDATA%\com.admin.etbsavemanager\nexus-api.json`（Tauri app data 目录）。
- 只在 Rust 进程里使用；前端调用 `nexus_key_status` 只能拿到末 4 位与账号名。
- 不在仓库内，`.gitignore` 也额外忽略了 `nexus-api.json`，防止误拷贝后提交。
- 更换 / 清除：模组页右上角钥匙图标。

轮换步骤：Nexus → Account → API Access → 删除旧 key → 生成新 key → 粘进应用。泄露时先在
网站撤销，再更换。

## 类型筛选

Nexus 的 `category` 对这个游戏只有一个值（Miscellaneous），当筛选项没有意义；真正区分类型的是
`tags`（Gameplay / Quality of Life / User Interface / Translation…）。整库 127 个模组里 46 个带标签，
共 28 种。

- 目录查询里一起取 `tags { name }`，与列表同一次请求，不额外消耗额度。
- 缓存存英文原名，作为筛选键；显示时经 `src/utils/nexusTags.ts` 映射到 `mods.nexus.tags.*`，
  没映射过的新标签直接显示英文，不会露出 key。
- 选中的标签同时作用于主网格和标题栏搜索；刷新后该标签不存在了会自动回到「全部类型」。

## 为什么没有「一键安装」

Personal API key 非 Premium 时，`download_link.json` 返回 403；直链下载属于 Premium 权益。
非 Premium 只能走 `nxm://` 协议，而该链接由网页生成、带时效签名，无法程序化获取。所以卡片
点击后跳到模组页，由用户在网页下载。

Premium 账号可以在此基础上加：`download_link.json` → 下载压缩包 → 解压到
`EscapeTheBackrooms/Binaries/Win64/ue4ss/Mods` → 写入 `mods.txt`。

## 涉及文件

- `src-tauri/src/nexus.rs` — 目录拉取、缓存、额度闸门、密钥读写
- `src/services/nexusService.ts` — 前端桥接与错误码映射
- `src/stores/nexusStore.ts` — 模组库与标题栏搜索共用的状态（目录、加载、查询词）
- `src/components/mods/NexusLibrary.tsx` — 卡片网格、排序、密钥设置
- `src/components/feature/TitleBarSearch.tsx` — 模组页的标题栏搜索（替换掉存档筛选语义）
- `src/views/Mods.tsx` — 游戏目录栏 + 模组库
