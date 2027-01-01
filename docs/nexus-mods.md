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

## 合规标识

按 [API Acceptable Use Policy](https://help.nexusmods.com/article/114-api-acceptable-use-policy)，
所有发往 Nexus 的请求都由 Rust 客户端的 `default_headers` 统一带上：

- `Application-Name: ETB Save Manager`（跨版本固定）
- `Application-Version: <CARGO_PKG_VERSION>`（随版本号自动同步，SemVer）

定义见 `nexus.rs` 的 `APPLICATION_NAME` / `APPLICATION_VERSION` / `app_headers()`，
`nexus.rs` 与 `nexus_download.rs` 两个 HTTP 客户端共用，避免漏掉任何调用点。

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
- **单行工具带（无重复 Header）**：页面内不再重复放「模组库」大标题与计数行（页面名已在标题栏）。唯一一条工具带左侧放
  标签（露出最高频 6 个标签 + 「更多」列表，点当前标签可取消），右侧依次是游戏目录状态胶囊、刷新、密钥设置弹层、
  只看收藏和带滑块的「热门 / 更新」轨道，全部等高 `h-8`。弹层锚定在各自按钮下方，不把卡片往下顶。
- **Nexus 式实体卡与页内速览**：实体卡分三段——顶部 16:9 干净封面（`object-contain` 原图完整放进深色衬底舞台，非 16:9
  封面也不裁切文字；封面内没有任何文字、徽章或按钮覆盖层）；封面外紧贴下方的 `h-8` 统计横条（下载量、点赞数、版本号或
  相对更新时间）；实体卡底栏 `h-14`（加粗标题 + 主题色主标签与作者，右侧收藏按钮）。无图或封面失效时显示双字母几何海报。
  整张卡是一个按钮：封面、统计条、标题区任何一处都进同一个模组页，只有收藏按钮是独立目标（`z-20` 压住整卡按钮的
  `z-10`）。外部打开只由模组页的「前往 Nexus 下载」触发。
- **每个模组有自己的页面**（`/mods/:modId`，`src/views/ModDetail.tsx`）：开放式首屏——左侧封面保留原比例
  （`object-contain`，背后垫一张局部模糊副本填满留白，不裁切封面上的字），右侧放标签（可点回网格筛选）、标题、作者/版本/相对更新、
  摘要、下载·点赞·大小三项指标和胶囊操作（主按钮与「打开文件页」都直达 Nexus `?tab=files`），不叠外描边与重复信息卡。
  前置模组在首屏下方单独成行（库内进对应详情、库外打开外链、无链接只读展示；详情页挂载时预热共享目录保证库内判定准确）。
  下方工具行放「简介 / 文件」分段切换栏（默认简介，`group` 12 = `control` 8 滑块 + `p-1` 4，宽度 216 = 2×104 + 2×4），
  内容面板只承载当前页签：简介为 BBCode 排版，文件页列出全部文件（版本/大小/上传日期，MAIN 置顶高亮标「本体」）。发布/更新日期与
  Nexus 主页入口收在页脚；会话内存缓存详情避免回访闪骨架，按模组 id 重置默认「简介」页签。
- **详情数据一次请求、按模组落盘**：`mod(modId, gameId)` 与 `modFiles(modId, gameId)` 放在同一个 GraphQL 文档里（一次 HTTP），
  结果写到 `nexus-mod-<id>.json` 缓存 24h，重复进入不耗额度；`gameId` 每进程解析一次并记忆。失败仍按
  `nexus-quota-low` / `nexus-invalid-key` / `nexus-offline` 三码提示。
- **连续几何与性能**：主网格使用 `useGridFlow`（`minColumnWidth: 248`、`ratio: 9/16`、`extraHeight: 88`），槽位高度由模型直接
  写成 `宽 × 9/16 + 88px`，封面高度始终精确等于 `宽 × 9/16`，侧栏展开收起与筛选排序只插值位置和宽度。封面不做悬停位图缩放，
  卡片内部零 `backdrop-filter`，`ModCard` 用 `memo` 与稳定回调避免无关重渲染。纯筛选函数在 `src/utils/nexusCatalog.ts`。
  槽位**不用** `content-visibility: auto`：它隐含 paint containment，会把卡片的投影裁在槽位盒子里（实测 127 张卡片滚动帧
  p95 有它 7.8ms、无它 7.4ms，省不下东西），离屏代价由封面 `loading="lazy"` 与 `contain: layout` 承担。
- **卡片投影走 `shadow-media`**：两层柔和投影（`0 1px 3px` + `0 6px 18px -2px`），**不含** `0 0 1px` 发丝线与 `ring`——1px 线
  会贴着 16px 底角弧画出一道“边框”。悬停只加深到 `shadow-media-hover`，不加描边。
- **圆角与间距依法走 token**（见 `docs/design/radius.md`、`chromeLayout.ts`）：卡片 `surface` 16，其余控件 `control` 8，
  「热门 / 更新」轨道 `group` 12 = 8 + 4（`p-1` + 64 宽 `h-6` 滑块，轨道宽 136 = 2×64 + 2×4）；浮层 `surface` 16 = 菜单项 8 + `p-2`。
  卡片四角 16，封面由卡片裁切上圆下直，封面与 `<img>` 自身不写圆角。页面间距只取 4/8/12/16 四档（页面 24 由外层 `px-6` 给），
  没有 6/10/14 这类半档。
- **「更多」列表的滚动条不吃行宽**：用 `menu-scrollbar`（轨道 `scrollbar-gutter: stable` 8px、滑块可见 4px），列表只留
  `py-2 pl-2` 不再留 `pr`——8px 轨道正好占掉右侧那一档，菜单左右留白都是 8，滚动前后行宽不变（不跳宽）。

## 为什么没有「一键安装」

Personal API key 非 Premium 时，`download_link.json` 返回 403；直链下载属于 Premium 权益。
非 Premium 只能走 `nxm://` 协议，而该链接由网页生成、带时效签名，无法程序化获取。所以模组页的
「前往 Nexus 下载」「打开文件页」直接跳到模组网页的文件页（`?tab=files`），由用户在网页下载。

Premium 账号可以在此基础上加：`download_link.json` → 下载压缩包 → 解压到
`EscapeTheBackrooms/Binaries/Win64/ue4ss/Mods` → 写入 `mods.txt`。

## 涉及文件

- `src-tauri/src/nexus.rs` — 目录拉取、缓存、额度闸门、密钥读写、单模组详情（含文件与前置）缓存
- `src/services/nexusService.ts` — 前端桥接与错误码映射
- `src/stores/nexusStore.ts` — 模组库与标题栏搜索共用的状态（目录、查询词、标签、排序、收藏）
- `src/views/ModDetail.tsx` — 单个模组页（开放首屏、前置条、「简介 / 文件」滑块切换面板）
- `src/utils/nexusDetail.ts` — 详情页纯函数（文件排序与本体选取、KB/MB/GB 大小格式化、`?tab=files` 链接）
- `src/utils/nexusBbcode.ts` — Nexus BBCode → 安全 HTML（先转义再加白名单标签）
- `src/utils/nexusCatalog.ts` — 本地筛选、排序、标签计数与主标签选择的纯函数
- `src/components/mods/NexusLibrary.tsx` — 单行工具带（标签、排序、收藏筛选、游戏目录入口、刷新、密钥弹层）与连续网格
- `src/components/mods/ModCard.tsx` — Nexus 式三段实体卡、整卡单一命中区、无图海报占位与骨架
- `src/components/feature/TitleBarSearch.tsx` — 模组页的标题栏搜索（与页面共享 `nexusStore.query`）
- `src/views/Mods.tsx` — 游戏目录弹出式状态胶囊 + 模组库
