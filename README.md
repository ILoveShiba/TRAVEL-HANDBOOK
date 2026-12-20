# 旅行手冊製作系統｜Travel Guide Studio

單檔預編譯的互動式旅遊手冊製作與共編系統，支援 Google 白名單登入、Firebase 即時同步、旅伴共同編輯、台銀當日匯率圓餅圖預算統計、免登入唯讀分享、PDF 匯出與離線單檔 HTML 下載。

## 本機啟動（不需安裝套件）

1. 複製 `.env.example` 為 `.env`，填入 Firebase 設定與主管理者 Email。
2. 執行內建伺服器：

```powershell
node server.cjs --open
```

啟動後自動開啟 `http://localhost:5173`（同時提供 `/env-config.js` 即時讀取 `.env` 與 `/api/bot-rates` 台銀匯率代理）。

## 修改 `src/` 後重新建置

第一次在本機編譯前安裝 TypeScript 依賴：

```powershell
npm install
```

之後修改完 `src/` 程式碼即可一鍵重建 `index.html` 與 `TravelGuideStudio.html`：

```powershell
npm run build
```

其他常用指令：

- `npm start`：啟動本機伺服器並開啟瀏覽器（同 `node server.cjs --open`）
- `npm run env`：從 `.env` 重新產生 `env-config.js`
- `npm run typecheck`：執行 TypeScript 型別檢查

## 部署至 GitHub Pages

本專案已內建 `.github/workflows/deploy.yml`：

1. 至 Repo **Settings → Secrets and variables → Actions** 新增 6 個 Secrets（對應 `.env.example`）：
   - `VITE_FIREBASE_DB_URL`
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_ADMIN_EMAIL`
2. 至 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。
3. 至 Firebase Console → **Authentication → Settings → Authorized domains** 新增 `<你的GitHub帳號>.github.io`。
4. 推送至 `main` 分支即自動產生 `env-config.js` 並發佈 `_site/` 至 GitHub Pages。
