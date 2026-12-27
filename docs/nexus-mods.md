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
`totalCount` 为止。当前 127 个模组 → **2 次请求**。字段覆盖卡片与速览：`modId / name / author /
version / summary / downloads / endorsements / updatedAt / updated_ts / cover / tags / page_url`。

## 额度预算

官方限制：20,000 次 / 24 小时，用完后降为 500 次 / 小时。请求头
`X-RL-Daily-Remaining`、`X-RL-Hourly-Remaining` 会回传实时余量，已解析并落盘。

本应用的请求模型：

| 行为                                 | 请求数          |
| ------------------------------------ | --------------- |
| 首次进入 / 缓存超过 24h              | 2               |
| 手动刷新                             | 2，且 60 秒冷却 |
| 标题栏搜索、排序、切换语言、收藏筛选 | 0（全部本地）   |
| 保存 / 校验密钥                      | 0               |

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
- 选中的标签同时作用于主网格和标题栏搜索；刷新后该标签不存在了会自动回到「全部」。

## 页面与交互结构

- **搜索只放在标题栏**：模组页不写第二个搜索框。`nexusStore.query` 是标题栏输入框与页面网格的
  唯一数据源；按 `Esc` 或点击外部关闭搜索浮层时**保留**当前筛选，关闭态输入框右侧的 `×`（或空态的
  「清除筛选」按钮）才清空。多词查询按空白分词，对名称、作者、简介、版本和标签做本地 `AND` 匹配。
- **紧凑头部与弹出式工具**：标题与结果数在左，右侧依次是游戏目录状态胶囊（弹出路径、选择文件夹、
  打开目录）、刷新按钮和钥匙图标（密钥设置弹层）。两个弹层都不把卡片往下顶。
- **标签带与排序**：直接露出最高频的 6 个标签（点当前标签可取消），「更多」展开带计数与勾选的列表；
  右侧是本地收藏筛选（存于 `modsNexusFavorites`）和带滑块的「热门 / 更新」轨道。
- **封面海报卡与页内速览**：整张卡就是 16:10 封面，底部叠一块无模糊的半透明深色信息舱（标题、作者、下载量），
  左上主标签（自动跳过语言标签）、右上本地收藏；无图或封面失效时显示双字母几何海报。点击卡片或标题栏搜索结果，
  打开页内速览弹层（大图、作者/版本、下载/点赞/更新时间、可点击的标签、简介、收藏与「前往 Nexus 下载」），
  点速览里的标签会筛选主网格并关闭弹层。外部打开统一由速览的主按钮触发，不再点卡片就跳浏览器。
- **连续几何与性能**：主网格使用 `useGridFlow`（`minColumnWidth: 236`、`ratio: 0.625`），侧栏展开收起与筛选排序
  通过位置/宽度插值过渡。卡片内部不放 `backdrop-filter`（避免滚动与缩放时反复重算背景模糊），槽位开启
  `content-visibility: auto` 让屏幕外卡片跳过绘制，`ModCard` 使用 `memo` 与稳定回调避免搜索输入时整表重渲染。
  纯筛选函数在 `src/utils/nexusCatalog.ts`。

## 为什么没有「一键安装」

Personal API key 非 Premium 时，`download_link.json` 返回 403；直链下载属于 Premium 权益。
非 Premium 只能走 `nxm://` 协议，而该链接由网页生成、带时效签名，无法程序化获取。所以速览弹层的
「前往 Nexus 下载」跳到模组网页，由用户在网页下载。

Premium 账号可以在此基础上加：`download_link.json` → 下载压缩包 → 解压到
`EscapeTheBackrooms/Binaries/Win64/ue4ss/Mods` → 写入 `mods.txt`。

## 涉及文件

- `src-tauri/src/nexus.rs` — 目录拉取、缓存、额度闸门、密钥读写
- `src/services/nexusService.ts` — 前端桥接与错误码映射
- `src/stores/nexusStore.ts` — 模组库与标题栏搜索共用的状态（目录、查询词、标签、排序、收藏、预览目标）
- `src/utils/nexusCatalog.ts` — 本地筛选、排序、标签计数与主标签选择的纯函数
- `src/components/mods/NexusLibrary.tsx` — 标签带、排序、收藏筛选、密钥弹层与连续网格
- `src/components/mods/ModCard.tsx` — 封面卡、无图海报占位与骨架
- `src/components/mods/ModPreviewDialog.tsx` — 页内速览弹层（退场冻结快照）
- `src/components/feature/TitleBarSearch.tsx` — 模组页的标题栏搜索（与页面共享 `nexusStore.query`）
- `src/views/Mods.tsx` — 游戏目录弹出式状态胶囊 + 模组库
