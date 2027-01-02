# 架构与代码地图

> 只读需要的一节；样式规则见 `styling.md`，i18n 见 `i18n.md`，命令与提交见 `workflow.md`。

## 技术栈

- **前端**：React 19 + TypeScript + React Router 7 + Zustand 5，Vite 8，pnpm
- **样式**：Tailwind CSS v4（`@tailwindcss/vite`），语义 token 映射 CSS 变量，经 `html[data-theme]` 切换主题
- **后端**：Tauri 2.0（Rust），`uesave` 解析 UE4 存档；Windows 专用
- **i18n**：zustand 轻量 store（`src/i18n/loader.ts`），内置 zh-CN / en-US / zh-TW
- **图标 / 动效**：lucide-react；自研弹簧与补间工具（`src/utils/ui/`）

## src 目录

```
src/
├── adapters/tauri/archiveAdapter.ts   # 存档相关 Tauri invoke 适配器 + normalizeInvokeError
├── components/
│   ├── archive/       # ArchiveCard、EditPreviewCard、LevelPicker、MainsaveWarningBanner
│   ├── create/        # CreateStudio、CreationPreviewCard、LevelGallery(Card)
│   ├── layout/        # 外壳：Sidebar、TitleBar、TitleBarSearch、FloatingActionButton、
│   │                  #       chromeLayout、dockGeometry、SidebarGlyph
│   ├── loadout/       # LoadoutBoard、PlayerLoadoutSheet、ItemLibraryTile、useSpringScalePress
│   ├── mods/          # NexusLibrary、ModCard、DownloadSheet、ModInstallSheet、DownloadGuideRail、SpringPressButton
│   ├── settings/      # ThemeStudio、PerformanceMonitor
│   ├── trash/         # TrashCard、TrashDock、TrashTitleBarMeta
│   └── ui/            # Icon、BaseModal、ConfirmModal、PromptPopup、NotificationPopup、
│                      # PopoverPanel、SegmentedControl、SpringSegmentedControl、Switch、ErrorBoundary
├── config/            # sidebarMenu、updateConfig、version
├── data/              # endingsData（层级/结局路线）、items（物品注册表：ID/图标/英文名/拼音）
├── domain/archive/    # 纯业务逻辑：creation（创建草稿与校验）、models（领域类型）、nameConflict（重名识别）
├── hooks/             # useGridFlow、useCardSpringMotion、useModalPresence、useToast、useAppUpdate
├── i18n/              # loader.ts、index.ts、releaseNotes.ts、locales/
├── services/          # notificationService、popupService、resourceScheduler、storageService、updateService
│   └── mods/          # nexusService（Nexus 桥接/下载）、modService（游戏目录）、modInstallService（安装计划/卸载）
├── stores/            # zustand：appStore、archiveStore、downloadStore、nexusStore、themeStore、trashStore、undoStore
├── styles/            # tailwind.css、variables.css、animations.css、radius.ts、themes/*.css + loadTheme.ts
├── types/index.ts     # 跨层共享类型（ArchiveData / UI / 更新 / 资源调度）
├── utils/
│   ├── archive/       # 创建辅助、存档搜索、编辑草稿状态、层级名、Steam ID、回收站过滤
│   ├── nexus/         # BBCode、目录筛选排序、详情格式化、标签映射、下载指引与错误文案
│   ├── ui/            # format（cn/formatDate/formatFileSize）、motion（token/补间/退场）、
│   │                  # spring、toastLayout、gridFlowLayout
│   └── runtime/       # polyfills、disableInteractions、floatingButtonProtection
├── views/             # 路由页面：Home、EditArchive、Mods、ModDetail、ModDownload、Trash、Settings、About
├── App.tsx            # 路由、全局快捷键、Sidebar/TitleBar、全局弹层与 ErrorBoundary
└── main.tsx           # 启动入口：初始化存储 / i18n，首帧后显示窗口
```

测试与源码同目录，放在各模块下的 `__tests__/`。

## src-tauri/src 后端模块

- **存档**：`save_loader` / `save_editor` / `save_batch` / `save_deleter` / `new_save` / `save_converter` / `save_utils` / `save_shared`
- **数据解析**：`cli_handlers`、`display_name`、`gensave_rename`、`player_data`、`error`
- **模组**：`mods`（UE4SS / 游戏路径）、`mod_install`（安装计划/备份/卸载）、`nexus`（目录/密钥/详情/额度）、`nexus_download`（直链 / nxm / 内嵌 WebView 下载）
- **系统**：`common`、`gpu_settings`、`get_file_path`、`system_commands`、`theme_commands`、`lib`（模块声明 + invoke 注册）

## 路由（App.tsx）

| 路径                          | 页面                           |
| ----------------------------- | ------------------------------ |
| `/`                           | Home（唯一非懒加载页面）       |
| `/about` `/settings`          | About / Settings               |
| `/mods` `/mods/:modId`        | Mods / ModDetail               |
| `/mods/:modId/download`       | ModDownload（内嵌 Nexus 页面） |
| `/trash`                      | Trash                          |
| `/select-create-mode`         | CreateStudio（惰性加载）       |
| `/create-archive`             | 重定向到 `?mode=single`        |
| `/quick-create-archive`       | 重定向到 `?mode=batch`         |
| `/edit-archive/:archiveData?` | EditArchive                    |

## 关键数据流

- **存档列表**：`useArchiveStore` 是列表唯一数据源；页面调用 `load()` / `refresh()`，写操作通过 store action + `archiveAdapter`。`domain/archive/creation.ts` 为纯函数（无 React/Tauri 依赖），可单测。
- **Nexus 模组**：`services/mods/nexusService.ts` 桥接 Rust 目录/详情/下载；`nexusStore` 存目录筛选状态，`downloadStore` 监听 `nexus-download-progress` 事件维护下载队列；纯筛选/格式化在 `utils/nexus/*`。后端细节见 `../features/nexus-api.md`、`../features/nexus-ui.md`。
- **通知 / 弹窗**：Toast 用 `useToast()` 或 `notify.*`（`notificationService`）；全局弹窗经 `popupService` + `usePopupStore`，由 `components/ui/PromptPopup.tsx` 渲染。
- **主题**：`stores/themeStore.ts` 通过 `@tauri-apps/api/core` invoke `get_theme_config` / `set_active_theme` 持久化，并切换 `document.documentElement[data-theme]`；额外主题 CSS 由 `loadTheme()` 懒加载。
- **资源调度**：`App.tsx` 启动/停止 `services/resourceScheduler.ts`，并按路由切换 operation。
- **i18n**：见 `i18n.md`。

## 新增代码放哪

- 新页面 → `views/`，在 `App.tsx` 注册路由，并在 `config/sidebarMenu.ts` 加导航项。
- 新纯逻辑 → 对应 `utils/<domain>/` 或 `domain/`；带 React 的复用逻辑 → `hooks/`。
- 新服务/桥接 → `services/`（模组相关放 `services/mods/`）。
- 新共享类型 → `types/index.ts`；领域模型放 `domain/archive/models.ts`。
- 新翻译 key/命名空间 → 遵循 `i18n.md`，三个 locale 同步补齐。
