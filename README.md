<p align="center">
  <img src="./docs/header-light.png" alt="ETB Save Manager — Escape The Backrooms save file editor for Windows" width="100%">
</p>

<p align="center">
  <a href="https://eververdants.github.io/ETBSaveManager/">Landing Page</a>
  <span> · </span>
  <a href="./README-CN.md">简体中文</a>
  <span> · </span>
  <a href="./README-HANT.md">繁體中文</a>
  <span> · </span>
  <a href="#">English</a>
</p>

<p align="center">
  <a href="https://github.com/Eververdants/ETBSaveManager/releases"><img src="https://img.shields.io/github/v/release/Eververdants/ETBSaveManager?label=latest%20release" alt="Latest Release"></a>
  <a href="https://github.com/Eververdants/ETBSaveManager/actions"><img src="https://img.shields.io/github/actions/workflow/status/Eververdants/ETBSaveManager/release.yml?label=CI%2FCD" alt="CI/CD Pipeline"></a>
  <a href="https://github.com/Eververdants/ETBSaveManager/releases"><img src="https://img.shields.io/github/downloads/Eververdants/ETBSaveManager/total?label=total%20downloads" alt="Total Downloads"></a>
  <a href="https://github.com/Eververdants/ETBSaveManager/stargazers"><img src="https://img.shields.io/github/stars/Eververdants/ETBSaveManager?label=stars" alt="GitHub Stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Eververdants/ETBSaveManager?label=license" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/platform-Windows-blue?label=platform" alt="Windows Only">
</p>

---

## Why ETB Save Manager?

Managing save files for _Escape The Backrooms_ on Windows can be frustrating — save files are scattered across game directories, indistinguishable by name alone, and prone to accidental overwrites. **ETB Save Manager** solves this by providing a clean, powerful desktop tool that lets you:

- **Browse and manage** all your _Escape The Backrooms_ save files in one place
- **Edit player data** — inventory items, sanity, and other UE4 save fields
- **Create new saves** from scratch, with full control over game state
- **Organize** saves with custom names, filtering, and batch operations
- **Recover deleted saves** with soft-delete and a built-in recycle bin

Whether you are a casual player wanting to keep your progress safe or a power user experimenting with different game states, ETB Save Manager gives you complete control over your _Escape The Backrooms_ save data.

---

## ✨ Features

### 📂 Save File Management

- **Save Operations** — Create, view, edit, hide/show, and delete saves
- **Soft Delete & Recycle Bin** — Accidentally deleted a save? Restore it from the recycle bin before permanent deletion
- **Batch Operations** — Select multiple saves at once to delete or toggle visibility in bulk
- **Sorting** — Sort saves by name, last modified date, or game level
- **Smart Filtering** — Filter saves by game level, difficulty, game mode, visibility, or search keywords
- **Fuzzy Search** — Type-ahead fuzzy matching to locate any save file instantly
- **Undo / Redo** — Undo and redo for delete, visibility, and batch delete operations
- **Smooth Archive Grid** — Responsive card grid that stays fluid even with hundreds of save files

### ✏️ Save Editor & Player Data Tools

- **Inventory & Loadout Editor** — Visual editor for the player's 4x3 inventory slots: add, remove, and modify items
- **Player Data Editor** — Edit sanity and other player stats stored in the UE4 save format
- **Unified Create Studio** — Single and batch archive creation with a level gallery, player/loadout configuration, and live preview

### 🧩 Mods (Nexus Integration)

- **Nexus Mod Library** — Browse the _Escape The Backrooms_ mod catalog with a personal Nexus API key, including tags, bookmarks, and local search
- **Mod Details & Files** — Per-mod pages with descriptions, prerequisites, and the full file list
- **In-App Download & Install** — Download eligible mods in-app or via the embedded files page, then install downloaded archives with prerequisite checks and backups

### 🎨 User Interface & Experience

- **Clean, Modern Design** — Intuitive layout with Tailwind CSS tokens and spring motion
- **10 Built-in Themes** — Light, Dark, and 8 colorful themes (Ocean, Forest, Sunset, Lavender, Rose, Mint, Peach, Sky)
- **Responsive Layout** — Collapsible sidebar and adaptive components that work at any window size
- **Hardware Accelerated Rendering** — GPU-optimized rendering pipeline for consistently smooth performance
- **Global Search** — Press `Ctrl+F`, `Ctrl+K`, or `F3` from anywhere in the app to open the search palette
- **Toast Notifications** — Non-intrusive banners with quick undo actions
- **Unified Settings** — Centralized configuration for themes, language, GPU acceleration, update checks, and developer options

### 🌐 Internationalization (i18n)

| Language                       | File    |
| ------------------------------ | ------- |
| Simplified Chinese (简体中文)  | `zh-CN` |
| Traditional Chinese (繁體中文) | `zh-TW` |
| English                        | `en-US` |

> The default locale is `zh-CN`, auto-detected from the system language. The i18n system is modular — to add another language, register its locale pack in `src/i18n/loader.ts`.

---

## 🖼️ Screenshots

> Screenshots below are from an earlier release; the current build uses a redesigned interface.

<p align="center">
  <img src="./docs/存档列表-en.jpg" alt="ETB Save Manager — main save list view showing archive cards with level names, difficulty tags, and player info" width="49%">
  <img src="./docs/创建存档页面第一步-en.jpg" alt="ETB Save Manager — standard create archive wizard step 1: selecting game level, difficulty, and player name" width="49%">
</p>
<p align="center">
  <img src="./docs/快速创建存档页面-en.jpg" alt="ETB Save Manager — quick create archive page for generating a new Escape The Backrooms save file in seconds" width="49%">
  <img src="./docs/编辑页面-en.jpg" alt="ETB Save Manager — save editor page with player data fields, inventory items, and sanity settings" width="49%">
</p>

---

## 🚀 Installation

### Option 1: Download Pre-built Installer (Recommended)

1. Go to the [latest release page](https://github.com/Eververdants/ETBSaveManager/releases/latest)
2. Download the Windows installer (`.exe` format)
3. Run the installer — no additional setup required

> **Note:** The app requires the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2), which is pre-installed on most modern Windows 10 and Windows 11 systems. If missing, the installer can fetch it automatically.

### Option 2: Build from Source

```bash
# Clone the repository
git clone https://github.com/Eververdants/ETBSaveManager.git
cd ETBSaveManager

# Install dependencies
pnpm install

# Run in development mode (hot-reload)
pnpm tauri dev

# Build for production (creates installer)
pnpm tauri build
```

**Prerequisites:**

- **Node.js `^20.19.0` or `>=22.12.0`** (CI uses Node.js 22) — Runtime
- **pnpm 10** — Package manager
- **Rust toolchain** — Required to compile the Tauri backend (`rustc`, `cargo`)
- **Platform-specific dependencies** — See the [Tauri v2 prerequisites guide](https://v2.tauri.app/start/prerequisites/) for your OS

---

## ❓ Frequently Asked Questions

**Q: Is this an official Fancy Games tool?**

A: No. ETB Save Manager is an **independent, community-built open-source project**. It is not affiliated with, endorsed by, or connected to Fancy Games or the developers of _Escape The Backrooms_.

**Q: Will editing save files corrupt my game?**

A: The editor validates data where possible, but modifying save files always carries some risk. **Always back up your original save files** before editing. The app's recycle bin feature provides a safety net — deleted originals can be restored.

**Q: Does this support the latest _Escape The Backrooms_ update?**

A: The tool supports the game content included in the current release. Check the [releases page](https://github.com/Eververdants/ETBSaveManager/releases) for the latest supported update.

**Q: How do I report a bug or request a feature?**

A: Open an issue on the [GitHub issue tracker](https://github.com/Eververdants/ETBSaveManager/issues). Feature requests and bug reports are both welcome.

---

## 🔧 Technology Stack

### Frontend

| Technology                                                            | Version | Purpose                         |
| --------------------------------------------------------------------- | ------- | ------------------------------- |
| [React](https://react.dev/)                                           | 19.x    | UI framework                    |
| [TypeScript](https://www.typescriptlang.org/)                         | 6.x     | Type-safe development           |
| [Vite](https://vite.dev/)                                             | 8.x     | Build tool and dev server       |
| [Tailwind CSS](https://tailwindcss.com/)                              | 4.x     | Theme system and utility styles |
| Built-in i18n store                                                   | —       | Internationalization (zustand)  |
| [React Router](https://reactrouter.com/)                              | 7       | SPA routing                     |
| [Zustand](https://zustand.docs.pmnd.rs/)                              | 5       | Global state management         |
| [Lucide](https://lucide.dev/)                                         | 1.x     | React icon library              |
| [vitest](https://vitest.dev/) + [fast-check](https://fast-check.dev/) | —       | Unit and property-based testing |

### Backend (Rust / Tauri)

| Technology                                                                             | Version | Purpose                                               |
| -------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------- |
| [Tauri](https://v2.tauri.app/)                                                         | 2.0     | Desktop application framework (Rust + WebView)        |
| [uesave](https://crates.io/crates/uesave)                                              | 0.7.1   | UE4 save file parsing and serialization               |
| [serde](https://serde.rs/) + serde_json                                                | —       | Data serialization / deserialization                  |
| [tokio](https://tokio.rs/) + [reqwest](https://docs.rs/reqwest/)                       | —       | Async HTTP client (update checks)                     |
| [walkdir](https://github.com/BurntSushi/walkdir) + [memmap2](https://docs.rs/memmap2/) | —       | Efficient file system traversal and memory-mapped I/O |
| [rayon](https://github.com/rayon-rs/rayon)                                             | —       | Parallel data processing                              |
| [chrono](https://github.com/chronotope/chrono)                                         | —       | Date and time handling                                |
| [uuid](https://github.com/uuid-rs/uuid)                                                | —       | Unique identifier generation                          |
| [regex](https://github.com/rust-lang/regex)                                            | —       | Regular expression pattern matching                   |
| [thiserror](https://docs.rs/thiserror/)                                                | —       | Ergonomic error type derivation                       |

---

## 🎨 Theme Gallery

ETB Save Manager ships with **10 built-in themes**:

### Base Themes

- **Light** — Clean light theme for daytime use
- **Dark** — Comfortable dark theme for low-light environments

### Color Themes

| Theme        | Description              | Palette             |
| ------------ | ------------------------ | ------------------- |
| **Ocean**    | Deep blue ocean-inspired | Blues, teals        |
| **Forest**   | Natural green forest     | Greens, earth tones |
| **Sunset**   | Warm orange sunset       | Oranges, reds       |
| **Lavender** | Soft purple lavender     | Purples, violets    |
| **Rose**     | Elegant pink rose        | Pinks, roses        |
| **Mint**     | Fresh mint green         | Mint, sage          |
| **Peach**    | Soft peach tones         | Peach, coral        |
| **Sky**      | Bright sky blue          | Sky blues, whites   |

---

## Project Structure

```
ETBSaveManager/
├── src/                              # React frontend (TypeScript)
│   ├── adapters/tauri/               # Archive Tauri IPC adapter
│   ├── components/
│   │   ├── archive/                  # Archive cards, preview, level picker, warnings
│   │   ├── create/                   # Create studio, level gallery, live preview
│   │   ├── layout/                   # Sidebar, titlebar, titlebar search, floating dock, chrome tokens
│   │   ├── loadout/                  # Inventory / loadout board and item library
│   │   ├── mods/                     # Nexus library, download & install sheets, guide rail
│   │   ├── settings/                 # Theme studio and developer performance overlay
│   │   ├── trash/                    # Trash cards, dock, titlebar meta
│   │   └── ui/                       # Reusable UI primitives and overlay hosts
│   ├── config/                       # Sidebar menu, update source, version
│   ├── data/                         # Endings / level routes, item catalog
│   ├── domain/archive/               # Pure archive creation logic, models, duplicate-name guard
│   ├── hooks/                        # Grid flow, spring motion, modal presence, toast, update hooks
│   ├── i18n/                         # Locale store, release-notes parser, 6 domain packs per locale
│   ├── services/                     # Storage, scheduler, updates, notifications, popups
│   │   └── mods/                     # Nexus bridge, game path, mod install service
│   ├── stores/                       # Zustand: app, archive, trash, nexus, download, theme, undo
│   ├── styles/                       # Tailwind entry, theme variables, radius mirror and presets
│   ├── types/                        # Shared TypeScript types
│   ├── utils/
│   │   ├── archive/                  # Creation, search, edit state, level names, Steam ID, trash
│   │   ├── nexus/                    # BBCode, catalog, detail, tags, download guide helpers
│   │   ├── ui/                       # Formatting, motion, spring, toast layout, grid layout
│   │   └── runtime/                  # Polyfills and global DOM guards
│   ├── views/                        # Page views
│   │   ├── Home.tsx                  # Archive list (main view)
│   │   ├── EditArchive.tsx           # Archive editor
│   │   ├── Mods.tsx                  # Nexus mod library
│   │   ├── ModDetail.tsx             # Mod detail and files
│   │   ├── ModDownload.tsx           # In-app Nexus download page
│   │   ├── Trash.tsx                 # Recycle bin
│   │   ├── Settings.tsx              # App settings
│   │   └── About.tsx                 # About and release notes
│   ├── App.tsx                       # Routes, shortcuts, overlays
│   └── main.tsx                      # App entry point
├── src-tauri/                        # Rust backend (Tauri)
│   └── src/
│       ├── lib.rs / main.rs          # Library and main entry points
│       ├── save_*.rs                 # Save loading, editing, creation, batch, deletion
│       ├── player_data.rs / display_name.rs
│       ├── nexus.rs / nexus_download.rs / mods.rs / mod_install.rs
│       ├── system_commands.rs / theme_commands.rs / gpu_settings.rs
│       └── cli_handlers.rs / common.rs / error.rs
├── public/                           # Static assets (icons, level images)
├── docs/
│   ├── agents/                       # Task-focused guides for coding agents
│   ├── design/                       # Design specs (radius system)
│   └── features/                     # Feature docs (Nexus API/UI, updater)
├── scripts/                          # Build, version sync, radius guard, image optimization
├── index.html                        # HTML entry point
├── vite.config.ts                    # Vite configuration
├── tsconfig.json                     # TypeScript config
├── eslint.config.js                  # ESLint config
├── package.json
└── pnpm-lock.yaml
```

---

## 🤝 Contributing

Contributions of all kinds are welcome! This is a personal student project, and any help — whether code, bug reports, translations, or documentation — is greatly appreciated.

- **🐛 Report bugs** — [Open a bug report](https://github.com/Eververdants/ETBSaveManager/issues)
- **💡 Request features** — [Open a feature request](https://github.com/Eververdants/ETBSaveManager/issues)
- **🌐 Add a translation** — The i18n system is modular; add new locale files to contribute a language
- **📧 Contact** — llzgd@outlook.com

---

## License

[MIT License](LICENSE) © 2026 Eververdants

---

## ⭐ Support the Project

ETB Save Manager is an open-source community project. If you find it useful, please consider supporting it:

<p align="center">
  <a href="https://github.com/Eververdants/ETBSaveManager/stargazers">
    <img src="https://img.shields.io/github/stars/Eververdants/ETBSaveManager?style=for-the-badge&label=Star%20on%20GitHub&logo=github" alt="Star on GitHub">
  </a>
</p>

---

## ⚠️ Disclaimer

This project is **not affiliated with, endorsed by, or connected to** Fancy Games or _Escape The Backrooms_ in any way.

Game assets (e.g., level icons, item sprites) are used **strictly for identification purposes** to help users recognize which level or item a save file belongs to.  
All rights to _Escape The Backrooms_ and its assets belong to their respective owners.

---

<p align="center">
  <sub>Built with ❤️ using <a href="https://react.dev/">React</a>, <a href="https://tailwindcss.com/">Tailwind CSS</a> and <a href="https://v2.tauri.app/">Tauri</a></sub>
</p>
