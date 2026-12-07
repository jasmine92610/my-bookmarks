# 拾光書籤收集器（Chrome 擴充功能）

搭配 **拾光書籤** 使用的 Chrome Manifest V3 擴充功能，支援從 **Threads、Instagram、Facebook、X（Twitter）、小紅書** 的收藏夾批次自動捲動抓取，並一鍵匯入拾光書籤（自動網址去重、放入流浪收藏），同時內建「任意網頁一鍵收藏」與右鍵收藏。

## 安裝方式（免打包，直接載入）

1. 在 Chrome 網址列開啟 `chrome://extensions/`。
2. 開啟右上角的 **開發人員模式（Developer mode）**。
3. 點擊左上角 **載入未封裝項目（Load unpacked）**。
4. 選擇本專案中的 `extension` 資料夾即可完成安裝（建議釘選到瀏覽器工具列方便點選）。

## 使用方式

### 1. 批次抓取五大平台收藏夾
1. 進入欲抓取的平台收藏頁面（點擊擴充功能圖示也能直接用快捷按鈕跳轉）：
   - **Threads**：`https://www.threads.com/saved`
   - **Instagram**：個人檔案 →「珍藏」或任一珍藏分類頁
   - **Facebook**：`https://www.facebook.com/saved/`
   - **X（Twitter）**：`https://x.com/i/bookmarks`
   - **小紅書**：個人主頁 → 切換到「收藏」分頁
2. 點擊擴充功能圖示 → 選擇抓取上限與是否開啟「增量停止」→ 按下 **開始自動捲動抓取**。
   - 抓取期間頁面右下角會出現迷你進度膠囊，可隨時 **暫停 / 繼續 / 停止**（即使關閉彈出視窗，背景仍會持續抓取）。
   - 每個平台皆採用 **網路 API 攔截 + DOM 備援雙引擎**，避免虛擬捲動遺漏貼文並保留完整內文、作者、讚數與發布時間。
3. 抓完後按下 **一鍵匯入拾光書籤**：
   - 會自動切換或開啟你的拾光書籤分頁並完成合併去重（X 與小紅書會自動建立對應的自訂平台，若你已有自訂則沿用）。
   - 預設開啟「**匯入時自動辨識放入對應資料夾**」，會依資料夾名稱、繁中語意關鍵詞與既有收藏偏好自動歸類，無法確定的項目會安全放入流浪收藏。
   - 亦可點選 **下載 XLSX**（可直接用 Excel / Google 試算表開啟，或回匯至拾光書籤）或 **下載 JSON** 備份。

### 2. 一鍵收藏任意網頁（Web Clipper）
- 點擊擴充功能 → 切換至 **收藏當前分頁**，填寫標籤與備註後即可一鍵送入拾光書籤。
- 或在任意網頁／連結上按右鍵 → **收藏此頁面到「拾光書籤」**。

### 3. 連線設定
- 點擊彈出視窗右上角齒輪 `⚙` 可自訂拾光書籤網址（預設為 `https://jasmine92610.github.io/my-bookmarks/`，亦支援 `http://localhost` 或自訂網域）。
- 可勾選「匯入後自動觸發雲端同步」，若網站已登入 Google Apps Script 同步空間，匯入完成將自動上傳備份。

## 專案結構

```text
extension/
├── manifest.json          # Manifest V3 設定
├── background.js          # Service Worker：跨平台暫存、一鍵匯入路由、右鍵收藏
├── page-interceptor.js    # MAIN world 被動 API 攔截器（含早期封包緩衝）
├── content-collector.js   # 自動捲動控制器、增量停止與 Shadow DOM 懸浮進度條
├── bridge-shiguang.js     # 拾光書籤網頁端橋接腳本
├── popup.html / .css / .js# 手帳風彈出介面
├── shared/
│   └── normalize.js       # 網址正規化、平台偵測、資料合併與 JSON v6 匯出
├── adapters/              # 各平台獨立轉接器（未來改版只需修單一檔案）
│   ├── threads.js
│   ├── instagram.js
│   ├── facebook.js
│   ├── x.js
│   └── xiaohongshu.js
└── icons/                 # 擴充功能圖示
```
