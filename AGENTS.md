# AGENTS.md

## Project Overview

Vue-free React + Tauri 2.0 (Rust) desktop application. Save manager for "Escape The Backrooms" (UE4 game). Windows-only.

- **Frontend**: React 19 + TypeScript + React Router 7 + Zustand 5
- **Styling / Theme system**: Tailwind CSS v4 (`@tailwindcss/vite`), semantic color tokens mapped to CSS variables and switched via `html[data-theme]`
- **Backend**: Tauri 2.0 (Rust) with `uesave` crate for UE4 save parsing
- **i18n**: zustand-backed lightweight i18n store (`src/i18n/loader.ts`) with 3 bundled locales (zh-CN, en-US, zh-TW)
- **Build**: Vite 8, pnpm package manager

## Quick Commands

| Action              | Command            |
| ------------------- | ------------------ |
| Install             | `pnpm install`     |
| Dev (frontend only) | `pnpm dev`         |
| Dev (full Tauri)    | `pnpm tauri dev`   |
| Lint                | `pnpm lint`        |
| Lint + fix          | `pnpm lint:fix`    |
| Format check        | `pnpm format`      |
| Format fix          | `pnpm format:fix`  |
| Type check          | `pnpm typecheck`   |
| Test (single run)   | `pnpm test:unit`   |
| Test (watch)        | `pnpm test:watch`  |
| Build               | `pnpm build`       |
| Build (full Tauri)  | `pnpm tauri build` |

## Directory Structure

```
src/
├── adapters/tauri/         # Tauri IPC adapters (archiveAdapter, playerAdapter)
├── components/
│   ├── archive/            # ArchiveCard, LevelPicker, MainsaveWarningBanner
│   ├── feature/            # FloatingActionButton, TitleBarSearch, InventoryEditor
│   ├── layout/             # Unified Sidebar, TitleBar, chromeLayout geometry tokens
│   ├── modal/              # PromptPopup (global popup host)
│   ├── trash/              # TrashCard, TrashDock, TrashTitleBarMeta (trash chrome)
│   ├── system/             # PerformanceMonitor
│   ├── theme/              # ThemeSelector (Tailwind theme picker)
│   └── ui/                 # BaseModal, ConfirmModal, EmptyState, ErrorBoundary, Icon, NotificationPopup
├── config/                 # features, sidebarMenu, updateConfig, version
├── data/                   # endingsData (level routes)
├── domain/                 # Pure business logic (archive/player models, validators, services)
├── hooks/                  # React hooks (useToast)
├── i18n/                   # loader.ts (zustand i18n), index.ts, locales/
├── lib/                    # utils (cn, formatDate)
├── services/               # storageService, modService, resourceScheduler, updateService,
│                           # notificationService (toast store), popupService, themeStorage, logService
├── stores/                 # zustand: appStore, archiveStore, undoStore
├── styles/
│   ├── tailwind.css        # Tailwind entry: @theme tokens, base layer, animations
│   ├── themeStore.ts       # Preset themes, lazy extra-theme loading, persistence
│   ├── themes/*.css        # Per-theme CSS variable overrides (light/dark/ocean/...)
│   └── variables.css       # Layout/legacy design tokens
├── types/                  # Shared TypeScript types
├── utils/                  # Pure utilities (levelUtils, itemRegistry, nameParser, ...)
├── views/                  # Home, Settings, Mods, Trash, About, SelectCreateMode,
│                           # CreateArchive, QuickCreateArchive, EditArchive
├── App.tsx                 # App shell, routes, shortcuts, overlays
└── main.tsx                # Entry point
```

`src-tauri/` contains the Rust backend (unchanged by frontend migration).

## Styling & Theming Rules

- Use Tailwind utility classes in components. Semantic tokens (see `src/styles/tailwind.css`):
  `bg-canvas`, `bg-surface`, `bg-card`, `text-fg`, `text-fg-secondary`, `text-fg-tertiary`,
  `border-line`, `bg-primary`, `bg-ok-soft` / `text-ok`, `bg-danger-soft` / `text-danger`.
- **Radius**: 4px base, six shapes only — `rounded-mark` (4) / `rounded-control` (8) /
  `rounded-group` (12) / `rounded-surface` (16) / `rounded-sheet` (24) / `rounded-pill`.
  Buttons and inputs default to `control`; pill is opt-in for true capsules and circles.
  Never use `rounded-[Npx]`. Nested surfaces follow `outer = inner + padding`, both from the scale.
  JS geometry reads `RADIUS` from `src/styles/radius.ts`. Full spec: `docs/design/radius.md`;
  `pnpm test:unit` guards token parity and forbids off-scale values.
- **Icons**: `lucide-react`, rendered through `src/components/ui/Icon.tsx`. Pass the component
  (`icon={Search}`), not a name string. The wrapper sets `size="1em"` so `text-*` utilities keep
  controlling icon size; default stroke is 1.8. Do not reintroduce Font Awesome or a global icon registry.
- **Spacing**: everything sits on a 4px grid. Tiers live in `src/components/layout/chromeLayout.ts`
  (`SPACE`), with semantic roles: page gutter 24, surface padding 16, group gap 12, control padding 8,
  icon↔label 4–8. Same-level elements share one tier; nested surfaces step down; audit by visible edges.
- Theme-dependent tokens are declared with `@theme inline` as references to CSS variables defined in
  `src/styles/themes/*.css`. Switching `document.documentElement[data-theme]` updates every utility.
- Extra themes are lazy loaded via `loadTheme()` in `src/styles/themes/loadTheme.ts`.
- Do not reintroduce a separate CSS-variable theme system outside Tailwind.

## State & Architecture

- **Global state**: zustand stores in `src/stores/` (`appStore`, `archiveStore`, `undoStore`)
  plus service-backed stores (`useNotificationStore`, `usePopupStore`, `useI18nStore`, `useThemeStore`).
- **Archive data**: `useArchiveStore` is the single source of truth for the archive list; pages call
  `load()` / `refresh()` and update via store actions.
- **i18n**: use `useI18n()` from `@/i18n/loader` (`const { t, te, locale } = useI18n()`).
  Keys are dotted paths into `locales/<locale>/index.ts`; interpolation uses `{name}`.
- **Toasts / popups**: `useToast()` or `notify.*`; global popup via `popupService`.
- **Routing**: routes are declared in `src/App.tsx` using React Router; views are lazy loaded
  (except Home).
- **Domain/services**: keep pure TS modules free of React and Tauri imports where possible.
- **Nexus**: `src-tauri/src/nexus.rs` reads the ETB catalog through GraphQL v2 (2 requests for
  the whole library, 24h disk cache, 60s refresh cooldown, daily-quota safety floor). The API key
  lives in the app data dir, never in the repo. UI: `src/components/mods/NexusLibrary.tsx`.
- **App updates**: Tauri updater plugin (`tauri-plugin-updater` + `@tauri-apps/plugin-updater`).
  Endpoint and public key live in `src-tauri/tauri.conf.json`; releases publish a signed
  `latest.json` built by `scripts/generate-updater-manifest.mjs`. See `docs/updater.md`.

## Conventions

- Components: `PascalCase.tsx`; hooks: `useCamelCase.ts`; keep `@/` alias imports.
- `pnpm typecheck` and `pnpm lint` must pass before committing; do not add `any` without reason.
- `AGENTS.md` and READMEs reflect the React + Tailwind stack — keep them in sync when architecture changes.
