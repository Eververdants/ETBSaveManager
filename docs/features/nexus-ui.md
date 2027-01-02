# Nexus 模组：页面与交互

> 数据来源、额度、密钥与下载路线见 `nexus-api.md`。

## 列表页（Mods + NexusLibrary）

- **搜索只放在标题栏**：模组页不写第二个搜索框。`nexusStore.query` 是标题栏输入框与页面网格的唯一数据源；按 `Esc` 或点击外部关闭搜索浮层时**保留**当前筛选，关闭态输入框右侧的 `×`（或空态「清除筛选」）才清空。多词查询按空白分词，对名称、作者、简介、版本和标签做本地 `AND` 匹配。
- **单行工具带（无重复 Header）**：页面内不再重复放「模组库」大标题与计数行（页面名已在标题栏）。工具带左侧放标签（露出最高频 6 个标签 +「更多」列表，点当前标签可取消），右侧依次是游戏目录状态胶囊、刷新、密钥设置弹层、只看收藏和带滑块的「热门 / 更新」轨道，全部等高 `h-8`。弹层锚定在各自按钮下方，不把卡片往下顶。
- **实体卡三段**：顶部 16:9 干净封面（`object-contain` 原图完整放进深色衬底舞台，不裁切文字；无覆盖层）→ 紧贴下方 `h-8` 统计条（下载、点赞、版本或相对更新时间）→ 底栏 `h-14`（标题 + 主题色主标签与作者 + 右侧收藏按钮）。无图/失效时显示双字母几何海报。整卡是一个按钮（同一命中区），收藏按钮是唯一独立目标（`z-20` 压住整卡按钮的 `z-10`）。
- **连续几何与性能**：主网格用 `useGridFlow`（`minColumnWidth: 248`、`ratio: 9/16`、`extraHeight: 88`）；侧栏展开收起与筛选排序只插值位置和宽度。封面不做悬停位图缩放，卡片内部零 `backdrop-filter`，`ModCard` 用 `memo` 与稳定回调避免无关重渲染。纯筛选函数在 `src/utils/nexus/catalog.ts`。槽位**不用** `content-visibility: auto`（会裁掉投影）；离屏代价由封面 `loading="lazy"` 与 `contain: layout` 承担。
- **投影与圆角**：卡片用 `shadow-media`（两层柔和投影，无 1px 发丝线/ring，悬停仅加深为 `shadow-media-hover`）；卡片 `surface` 16、其余控件 `control` 8，封面由卡片裁切上圆下直。间距只取 4/8/12/16 四档。
- **「更多」标签列表滚动条**：用 `menu-scrollbar`（`scrollbar-gutter: stable` 8px、滑块可见 4px），列表 `py-2 pl-2` 不再留 `pr`，滚动前后行宽不变。

## 模组详情页（`/mods/:modId` → `src/views/ModDetail.tsx`）

- **开放式首屏**：左侧封面保留原比例（`object-contain`，背后垫局部模糊副本填满留白，不裁切封面文字）；右侧放标签（可点回网格筛选）、标题、作者/版本/相对更新、摘要、下载·点赞·大小三项指标和胶囊操作（主按钮打开下载弹层 `DownloadSheet`；打开文件页走 `/mods/:modId/download`）。不叠外描边与重复信息卡。
- **前置模组单独成行**：库内进对应详情、库外打开外链、无链接只读展示；挂载时预热共享目录保证库内判定准确。
- **「简介 / 文件」分段切换**：默认简介；分段轨道 `group` 12 = `control` 8 滑块 + `p-1` 4，宽 216 = 2×104 + 2×4。简介用 `utils/nexus/bbcode.ts` 转安全 HTML；文件页列出全部文件（版本/大小/上传日期，MAIN 置顶高亮标「本体」）。发布/更新日期与 Nexus 主页入口收在页脚；会话内存缓存详情避免回访闪骨架，按模组 id 重置默认「简介」页签。
- **下载入口**：`DownloadSheet` 根据是否 Premium / 有 key / 作者开启直链给出可选下载方式；`ModDownload`（`/mods/:modId/download`）用内嵌 WebView 打开 Nexus 文件页，配合 `DownloadGuideRail` 三步指引、登录态检查与后台下载进度；已完成文件可交 `ModInstallSheet` 进入安装计划确认。

## 涉及文件（界面侧）

- `src/components/mods/NexusLibrary.tsx` — 单行工具带与连续网格
- `src/components/mods/ModCard.tsx` — 三段实体卡、整卡单一命中区、无图海报占位与骨架
- `src/views/ModDetail.tsx` — 单个模组页（首屏、前置条、简介/文件切换）
- `src/components/mods/DownloadSheet.tsx` / `ModInstallSheet.tsx` / `DownloadGuideRail.tsx` / `SpringPressButton.tsx`
- `src/views/ModDownload.tsx` — 内嵌 Nexus 文件页下载页
- `src/views/Mods.tsx` — 游戏目录状态胶囊 + 模组库
- `src/components/layout/TitleBarSearch.tsx` — 全局标题栏搜索（与页面共享 `nexusStore.query`）
- `src/utils/nexus/bbcode.ts` — Nexus BBCode → 安全 HTML（先转义再加白名单标签）
- `src/utils/nexus/detail.ts`、`src/utils/nexus/catalog.ts`、`src/utils/nexus/tags.ts`、`src/utils/nexus/ui.ts`（下载指引状态与错误文案）
