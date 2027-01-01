<p align="center">
  <img src="./docs/header-light-fz.png" alt="ETB Save Manager — 《逃離後室》存檔編輯與管理工具" width="100%">
</p>

<p align="center">
  <a href="https://eververdants.github.io/ETBSaveManager/">官網</a>
  <span> · </span>
  <a href="./README-CN.md">简体中文</a>
  <span> · </span>
  <a href="#">繁體中文</a>
  <span> · </span>
  <a href="./README.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Eververdants/ETBSaveManager/releases"><img src="https://img.shields.io/github/v/release/Eververdants/ETBSaveManager?label=最新版本" alt="最新版本"></a>
  <a href="https://github.com/Eververdants/ETBSaveManager/actions"><img src="https://img.shields.io/github/actions/workflow/status/Eververdants/ETBSaveManager/release.yml?label=CI%2FCD" alt="CI/CD 管道"></a>
  <a href="https://github.com/Eververdants/ETBSaveManager/releases"><img src="https://img.shields.io/github/downloads/Eververdants/ETBSaveManager/total?label=總下載量" alt="總下載量"></a>
  <a href="https://github.com/Eververdants/ETBSaveManager/stargazers"><img src="https://img.shields.io/github/stars/Eververdants/ETBSaveManager?label=星標" alt="GitHub 星標"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Eververdants/ETBSaveManager?label=授權" alt="MIT 授權"></a>
  <img src="https://img.shields.io/badge/platform-Windows-blue?label=平台" alt="僅限 Windows">
</p>

---

## 為什麼選擇 ETB Save Manager？

《逃離後室》（Escape The Backrooms）的存檔檔案散落在遊戲目錄中，僅憑檔案名稱難以區分，稍不注意就會被覆蓋或遺失。**ETB Save Manager** 為您提供了一個簡潔而強大的桌面工具，徹底解決存檔管理難題：

- **集中管理**所有《逃離後室》的存檔檔案，一目瞭然
- **編輯玩家資料** — 背包物品、理智值等 UE4 存檔欄位
- **建立新存檔** — 從零建立，全面控制遊戲狀態
- **整理歸類** — 支援自訂命名、智慧篩選和批次操作
- **資源回收筒保護** — 軟刪除機制，誤刪的存檔可隨時復原

無論是想保護遊戲進度的休閒玩家，還是需要測試不同遊戲狀態的核心玩家，ETB Save Manager 都能讓您完全掌控自己的存檔資料。

---

## ✨ 功能特性

### 📂 存檔管理

- **存檔操作** — 建立、檢視、編輯、隱藏/顯示與刪除存檔
- **軟刪除與資源回收筒** — 誤刪存檔可從資源回收筒復原，支援徹底刪除
- **批次操作** — 多選模式，同時刪除或批次切換顯示狀態
- **排序** — 依名稱、修改時間或遊戲關卡排序
- **智慧篩選** — 按遊戲關卡、難度、遊戲模式、顯示狀態或關鍵字篩選
- **模糊搜尋** — 輸入即搜，即時定位目標存檔
- **復原/重做** — 刪除、隱藏/顯示及批次刪除操作支援復原與重做
- **流暢列表** — 響應式卡片網格輕鬆承載數百個存檔

### ✏️ 存檔編輯與玩家資料工具

- **背包與裝備編輯器** — 視覺化編輯玩家 4×3 背包槽位，支援新增、刪除和修改物品
- **玩家資料編輯** — 編輯理智值等 UE4 存檔中的玩家屬性
- **統一建立工作台** — 單存檔與批次建立合一，提供關卡畫廊、玩家/背包設定與即時預覽

### 🧩 模組管理（Nexus 接入）

- **Nexus 模組庫** — 使用個人 Nexus API Key 瀏覽《逃離後室》模組目錄，支援標籤、收藏與本地搜尋
- **模組詳情與檔案** — 獨立模組頁顯示簡介、前置條件與完整檔案清單
- **應用內下載與安裝** — 支援應用內下載或內嵌檔案頁手動下載，並對已下載模組壓縮檔進行前置檢查、備份與安裝

### 🎨 使用者介面與體驗

- **簡潔現代的設計** — 直覺佈局搭配 Tailwind CSS 語意色板與彈簧動效
- **10 套內建主題** — 淺色、深色 + 8 套色彩主題（海洋、森林、日落、薰衣草、玫瑰、薄荷、蜜桃、天空）
- **響應式佈局** — 可摺疊側邊欄，自適應元件，適配任意視窗尺寸
- **硬體加速渲染** — GPU 最佳化渲染管線，始終保持流暢效能
- **全域搜尋** — 任意頁面按 `Ctrl+F`、`Ctrl+K` 或 `F3` 喚起搜尋面板
- **通知提示** — 輕量 Toast 提示，支援復原等快捷操作
- **統一設定面板** — 集中管理主題、語言、GPU 加速、更新檢查與開發者選項

### 🌐 多語言支援

| 語言 | 語言檔案 |
|------|----------|
| 繁體中文 | `zh-TW`（預設，隨系統語言自動選擇） |
| 简体中文 | `zh-CN` |
| English (英文) | `en-US` |

> 國際化系統採用模組化設計，歡迎社群貢獻更多語言。新增語言需在 `src/i18n/loader.ts` 中註冊語言包。

---

## 🖼️ 介面預覽

> 以下截圖來自較早版本，目前版本已採用重構後的介面。

<p align="center">
  <img src="./docs/存檔列表-zh.jpg" alt="ETB Save Manager — 存檔主列表檢視，展示包含關卡名稱、難度標籤和玩家資訊的存檔卡片" width="49%">
  <img src="./docs/建立存檔頁面第一步-zh.jpg" alt="ETB Save Manager — 標準建立存檔精靈第一步：選擇遊戲關卡、難度和玩家名稱" width="49%">
</p>
<p align="center">
  <img src="./docs/快速建立存檔頁面-zh.jpg" alt="ETB Save Manager — 快速建立存檔頁面，數秒內產生新的逃離後室存檔檔案" width="49%">
  <img src="./docs/編輯頁面-zh.jpg" alt="ETB Save Manager — 存檔編輯頁面，包含玩家資料欄位、背包物品和理智值設定" width="49%">
</p>

---

## 🚀 安裝方式

### 方式一：下載安裝包（推薦）

1. 前往 [最新發佈頁面](https://github.com/Eververdants/ETBSaveManager/releases/latest)
2. 下載 Windows 安裝包（`.exe` 格式）
3. 執行安裝程式 — 無需額外設定

> **提示：** 本應用需要 [WebView2 執行階段](https://developer.microsoft.com/microsoft-edge/webview2)，Windows 10/11 通常已預裝。如未安裝，安裝程式可自動獲取。

### 方式二：從原始碼建置

```bash
# 克隆倉庫
git clone https://github.com/Eververdants/ETBSaveManager.git
cd ETBSaveManager

# 安裝依賴
pnpm install

# 開發模式執行（熱重載）
pnpm tauri dev

# 建置生產版本（產生安裝包）
pnpm tauri build
```

**環境需求：**

- **Node.js `^20.19.0` 或 `>=22.12.0`**（CI 使用 Node.js 22）— 執行環境
- **pnpm 10** — 套件管理工具
- **Rust 工具鏈** — 編譯 Tauri 後端所需（`rustc`、`cargo`）
- **平台相關依賴** — 參見 [Tauri v2 環境設定指南](https://v2.tauri.app/start/prerequisites/)

---

## ❓ 常見問題

**問：這是 Fancy Games 的官方工具嗎？**

答：不是。ETB Save Manager 是一個**獨立的、社群開源專案**，與 Fancy Games 或《逃離後室》的開發者沒有任何關聯或背書關係。

**問：編輯存檔會導致遊戲損壞嗎？**

答：編輯器會在可能範圍內驗證資料，但修改存檔檔案始終存在一定風險。**編輯前請務必備份原始存檔**。應用內的資源回收筒功能提供了一層安全保障 — 誤刪的原始存檔可以復原。

**問：是否支援最新的《逃離後室》版本？**

答：工具支援目前版本所含的遊戲內容。請查看[發佈頁面](https://github.com/Eververdants/ETBSaveManager/releases)取得最新支援的更新。

**問：如何回報 Bug 或請求新功能？**

答：請在 [GitHub Issue 追蹤器](https://github.com/Eververdants/ETBSaveManager/issues) 提交 Issue。歡迎 Bug 回報和功能請求。

---

## 🔧 技術棧

### 前端

| 技術 | 版本 | 用途 |
|------|------|------|
| [React](https://react.dev/) | 19.x | UI 框架 |
| [TypeScript](https://www.typescriptlang.org/) | 6.x | 型別安全開發 |
| [Vite](https://vite.dev/) | 8.x | 建置工具和開發伺服器 |
| [Tailwind CSS](https://tailwindcss.com/) | 4.x | 主題系統與原子化樣式 |
| 內建 i18n Store | — | 國際化（zustand） |
| [React Router](https://reactrouter.com/) | 7 | 單頁應用路由 |
| [Zustand](https://zustand.docs.pmnd.rs/) | 5 | 全域狀態管理 |
| [Lucide](https://lucide.dev/) | 1.x | React 圖示庫 |
| [vitest](https://vitest.dev/) + [fast-check](https://fast-check.dev/) | — | 單元測試與屬性測試 |

### 後端（Rust / Tauri）

| 技術 | 版本 | 用途 |
|------|------|------|
| [Tauri](https://v2.tauri.app/) | 2.0 | 桌面應用框架（Rust + WebView） |
| [uesave](https://crates.io/crates/uesave) | 0.7.1 | UE4 存檔檔案解析與序列化 |
| [serde](https://serde.rs/) + serde_json | — | 資料序列化/反序列化 |
| [tokio](https://tokio.rs/) + [reqwest](https://docs.rs/reqwest/) | — | 非同步 HTTP 用戶端（更新檢查） |
| [walkdir](https://github.com/BurntSushi/walkdir) + [memmap2](https://docs.rs/memmap2/) | — | 高效檔案遍歷與記憶體映射 I/O |
| [rayon](https://github.com/rayon-rs/rayon) | — | 並行資料處理 |
| [chrono](https://github.com/chronotope/chrono) | — | 日期時間處理 |
| [uuid](https://github.com/uuid-rs/uuid) | — | 唯一識別碼產生 |
| [regex](https://github.com/rust-lang/regex) | — | 正規表示式模式配對 |
| [thiserror](https://docs.rs/thiserror/) | — | 錯誤型別推導 |

---

## 🎨 主題畫廊

ETB Save Manager 內建 **10 套主題**：

### 基礎主題
- **Light（淺色）** — 清新的淺色日間主題
- **Dark（深色）** — 舒適的深色夜間主題

### 色彩主題
| 主題 | 描述 | 色調 |
|------|------|------|
| **Ocean（海洋）** | 深藍色海洋風格 | 藍色系、青色系 |
| **Forest（森林）** | 自然綠色森林風格 | 綠色系、大地色系 |
| **Sunset（日落）** | 溫暖橙色日落色調 | 橙色系、紅色系 |
| **Lavender（薰衣草）** | 柔和紫色薰衣草 | 紫色系、紫羅蘭色系 |
| **Rose（玫瑰）** | 優雅粉色玫瑰 | 粉色系 |
| **Mint（薄荷）** | 清新薄荷綠 | 薄荷色、鼠尾草色 |
| **Peach（蜜桃）** | 柔和蜜桃色調 | 蜜桃色、珊瑚色 |
| **Sky（天空）** | 明亮天空藍 | 天藍色、白色系 |

---

## 專案結構

```
ETBSaveManager/
├── src/                              # React 前端（TypeScript）
│   ├── adapters/tauri/               # Tauri IPC 配接器
│   ├── components/
│   │   ├── archive/                  # 存檔卡片、關卡選擇與警告條
│   │   ├── create/                   # 建立工作台、關卡畫廊與預覽
│   │   ├── feature/                  # 浮動按鈕、標題欄搜尋
│   │   ├── layout/                   # 統一側邊欄、標題欄與佈局常數
│   │   ├── loadout/                  # 背包/裝備面板與物品庫
│   │   ├── modal/                    # 全域彈窗宿主
│   │   ├── mods/                     # Nexus 模組庫、下載與安裝面板
│   │   ├── settings/                 # 即時主題預覽
│   │   ├── system/                   # 效能監視器
│   │   ├── theme/                    # 主題選擇器
│   │   ├── trash/                    # 資源回收筒卡片、工具塢與標題欄資訊
│   │   └── ui/                       # 可複用 UI 元件
│   ├── config/                       # 功能開關、側邊欄選單、更新設定與版本號
│   ├── data/                         # 結局與關卡路線資料
│   ├── domain/                       # 純業務邏輯（存檔與玩家模型）
│   ├── hooks/                        # React Hooks（網格流、彈簧動效、通知、更新）
│   ├── i18n/                         # 國際化狀態與語言包
│   │   ├── index.ts
│   │   ├── loader.ts
│   │   └── locales/
│   │       ├── en-US/
│   │       ├── zh-CN/
│   │       └── zh-TW/
│   ├── lib/                          # 通用小工具
│   ├── services/                     # 儲存、Nexus/模組、更新、排程與通知服務
│   ├── stores/                       # Zustand：應用、存檔、資源回收筒、Nexus、下載、復原
│   ├── styles/                       # Tailwind 入口、主題變數與預設
│   │   ├── tailwind.css
│   │   ├── themeStore.ts
│   │   ├── variables.css
│   │   └── themes/
│   ├── types/                        # 共享型別定義
│   ├── utils/                        # 工具函式（levelUtils、itemRegistry、fuzzyMatch 等）
│   ├── views/                        # 頁面檢視
│   │   ├── Home.tsx                  # 存檔列表（主檢視）
│   │   ├── EditArchive.tsx           # 存檔編輯器
│   │   ├── SelectCreateMode.tsx      # 建立模式選擇
│   │   ├── Mods.tsx                  # Nexus 模組庫
│   │   ├── ModDetail.tsx             # 模組詳情與檔案
│   │   ├── ModDownload.tsx           # 應用內下載頁面
│   │   ├── Trash.tsx                 # 資源回收筒
│   │   ├── Settings.tsx              # 應用設定
│   │   └── About.tsx                 # 關於頁面與更新公告
│   ├── App.tsx                       # 根元件、路由、快捷鍵與浮層
│   └── main.ts                       # 應用入口
├── src-tauri/                        # Rust 後端（Tauri）
│   └── src/
│       ├── lib.rs / main.rs          # 庫入口與主入口
│       ├── save_*.rs                 # 存檔載入、編輯、建立、批次與刪除
│       ├── player_data.rs / display_name.rs
│       ├── nexus.rs / nexus_download.rs / mods.rs / mod_install.rs
│       ├── system_commands.rs / theme_commands.rs / gpu_settings.rs
│       └── cli_handlers.rs / common.rs / error.rs
├── public/                           # 靜態資源（圖示、關卡圖片）
├── docs/                             # 截圖與文件
├── scripts/                          # 建置、版本同步與圖片最佳化腳本
├── dist/                             # 建置輸出
├── index.html                        # HTML 入口
├── vite.config.ts                    # Vite 設定
├── tsconfig.json                     # TypeScript 設定
├── eslint.config.js                  # ESLint 設定
├── package.json
└── pnpm-lock.yaml
```

---

## 🤝 參與貢獻

歡迎各種形式的貢獻！這是一個個人學生專案，任何幫助 — 無論是程式碼、Bug 回報、翻譯還是文件 — 都備受感激。

- **🐛 回報 Bug** — [提交 Bug 報告](https://github.com/Eververdants/ETBSaveManager/issues)
- **💡 功能建議** — [提交功能請求](https://github.com/Eververdants/ETBSaveManager/issues)
- **🌐 新增翻譯** — 國際化系統採用模組化設計，新增語言檔案即可貢獻新語言
- **📧 聯絡信箱** — llzgd@outlook.com

---

## 開源授權

[MIT License](LICENSE) © 2026 Eververdants

---

## ⭐ 支持專案

ETB Save Manager 是一個開源社群專案。如果您覺得它有用，歡迎在 GitHub 上為倉庫點亮星標！

<p align="center">
  <a href="https://github.com/Eververdants/ETBSaveManager/stargazers">
    <img src="https://img.shields.io/github/stars/Eververdants/ETBSaveManager?style=for-the-badge&label=在%20GitHub%20上點亮星標&logo=github" alt="在 GitHub 上點亮星標">
  </a>
</p>

---

## ⚠️ 免責聲明

本專案**與 Fancy Games 或《逃離後室》（Escape The Backrooms）沒有任何關聯、背書或連結關係**。

遊戲素材（如關卡圖示、物品圖示）**僅用於識別目的**，協助使用者辨認存檔所屬的關卡或物品。  
《逃離後室》及其素材的所有權利均屬於其各自所有者。

---

<p align="center">
  <sub>使用 ❤️ 和 <a href="https://react.dev/">React</a> + <a href="https://tailwindcss.com/">Tailwind CSS</a> + <a href="https://v2.tauri.app/">Tauri</a> 建置</sub>
</p>
