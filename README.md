# MangaLens AI（漫譯鏡）— 跨平台漫畫圖片與網頁自動翻譯工具

> **手機（Android Firefox / Edge ＋ Tampermonkey）與 iPad Safari 一鍵安裝連結**：
> https://raw.githubusercontent.com/awwmiracle-cmd/mangalens-ai/main/dist/userscript/mangalens-translator.user.js
>
> - **Chrome / Edge / Lemur 插件包**：[mangalens-chrome-extension.zip](https://raw.githubusercontent.com/awwmiracle-cmd/mangalens-ai/main/dist/mangalens-chrome-extension.zip)
> - **Firefox 插件包**：[mangalens-firefox-extension.xpi](https://raw.githubusercontent.com/awwmiracle-cmd/mangalens-ai/main/dist/mangalens-firefox-extension.xpi)

一套共用核心引擎的即時視覺翻譯工具，同時打包為：
1. **Chrome / Firefox Manifest V3 插件**（`dist/chrome-extension/`、`dist/firefox-extension/`）— 支援電腦 Chrome / Edge / Brave / Firefox、Android（Lemur / Quetta / Edge Canary）與 iOS Orion 瀏覽器。
2. **跨平台腳本版**（`dist/userscript/mangalens-translator.user.js`）— 支援 **Android Firefox / Edge（Tampermonkey）** 與 **iPhone / iPad Safari（Userscripts / Stay，免 Mac / 免 Xcode）**。

## 核心特色

- **圖片內文字即時辨識與重排（不只翻文章）**：支援一般網頁 `<img>` 及加密漫畫站 `<canvas>` 閱讀器，透過 Background Service Worker / `GM_xmlhttpRequest` 自動突破跨網域（CORS）與 CSP 限制。
- **對白框智能抹字（Border-Protected Inpainting）**：自動採樣紙張／氣泡底色，利用外框連通保護演算法保留漫畫對白框黑邊；針對複雜背景上的擬聲詞（SFX）或招牌，啟用多輪諧波擴散補背景。
- **專業台版漫畫直／橫排嵌字引擎**：
  - 自動判斷日漫直排（由上往下、由右往左）與美／韓漫橫排。
  - 支援正統繁體直排標點轉換（`「」`→`﹁﹂`、`……`→`⋮`）、**縱中橫（Tate-chu-yoko）**（`！？`、`！！`、兩位數自動橫排置中）、**禁則處理（Kinsoku Shori）**，以及二分搜尋最佳字體大小配適。
  - 內建字體大小縮放與直／橫排即時切換（0ms 本地重繪，不重複耗費 API 額度）。
- **韓漫長條圖自動切片**：偵測超高條漫自動重疊切片識別並無縫合併座標。
- **預設台灣繁體中文（漫畫慣用語）**：可在設定隨時切換「台灣繁體中文」、「香港繁體書面語」或「香港廣東話口語」。
- **網頁文章同步翻譯**：自動識別日／韓／英文段落，支援「原位替換（保持原本字型排版）」或「雙語對照」。
- **無破壞體驗**：每張翻譯圖皆可一鍵切換原圖／譯文、懸停檢視原文、以及一鍵下載高解析繁體中文漫畫 PNG。

---

## 安裝方式

### 1. 電腦（Chrome / Edge / Brave / Arc）
1. 打開瀏覽器，在網址列輸入 `chrome://extensions`（Edge 為 `edge://extensions`）。
2. 開啟右上角「**開發人員模式（Developer mode）**」。
3. 點擊「**載入未封裝項目（Load unpacked）**」，選擇本專案的 `dist/chrome-extension` 資料夾。
4. 點右上角拼圖圖示釘選 **MangaLens AI**，填入你的 **Google Gemini API Key**（推薦 `gemini-3.5-flash-lite`，速度最快、免費額度高且直排漫畫座標精準）或 OpenAI API Key，即可開始自動翻譯！

### 2. iPhone / iPad（Safari 原生使用 — 免 Mac / Xcode）
因為 Apple 系統限制 iOS 版 Chrome 無法安裝擴充功能，建議透過 iOS Safari + 免費開源腳本擴充功能使用：
1. 在 App Store 安裝免費的 **Userscripts**（或 **Stay**）。
2. 到 iOS「設定 → Safari → 延伸功能」開啟 **Userscripts** 並允許所有網站。
3. 將本專案編譯好的 `dist/userscript/mangalens-translator.user.js` 放進 Userscripts 的腳本資料夾（透過「檔案」App / iCloud Drive / AirDrop 即可）。
4. 用 Safari 打開任何漫畫網站或外語網頁，畫面右下角會出現可拖曳的「**譯**」懸浮圓鈕，點擊即可設定 API Key 與開啟全自動翻譯！
*(若 iPhone/iPad 使用 **Orion Browser**，亦可直接匯入 `dist/mangalens-chrome-extension.zip`。)*

### 3. Android 手機 / 平板
- **最推薦（最穩且持續更新）**：安裝 **Microsoft Edge**（或 **Firefox**）手機版 → 在擴充功能商店安裝 **Tampermonkey**（或 **Violentmonkey**）→ 匯入 `dist/userscript/mangalens-translator.user.js`（和 iPad Safari 共用同一個腳本檔！）。
- **直接匯入 Chrome 插件包**：安裝 **Lemur Browser（狐猴瀏覽器）**、**Quetta** 或 **Microsoft Edge Canary**（開啟開發者模式），直接匯入 `dist/mangalens-chrome-extension.zip`。

---

## 開發與建置指令

```bash
npm install
npm run typecheck   # TypeScript 嚴格型別檢查
npm test            # 執行核心演算法單元測試
npm run build       # 同時建置 Chrome MV3 插件、.zip、iOS Safari Userscript 與互動測試工作台
```

## 快捷鍵
- `Alt + M`：開啟／關閉即時自動翻譯
- `Alt + O`：一鍵切換原圖／譯文對照
- 圖片上按右鍵 → **「MangaLens：翻譯這張圖片（繁體中文）」**：單張精準翻譯
