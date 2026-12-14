# 潮汐監控 (Tide PWA)

台灣沿海 21 個測站的潮汐預報視覺化 PWA。以 Chart.js 繪製整月潮位曲線，標註滿潮／乾潮時間與潮高，並以橘色垂直線即時顯示當下時間。下方另有未來 7 天的浪高與風力預報。

🔗 **線上版本**：https://yisinluo.github.io/tide-pwa/

## 功能

- **測站切換** — 從基隆到宜蘭，涵蓋西岸、南端與東岸共 21 個測站
- **整月預報** — 每天約 600px 寬，可水平滑動瀏覽；打開或換站時自動捲到現在時間
- **漲退潮配色** — 上升段藍色 `#0066ff`、下降段綠色 `#008000`
- **潮汐標註** — 每個滿潮／乾潮點標示「大／中／小潮」、潮高 (m)、日期(星期) 時間；滿潮寫在點的上方、乾潮寫在下方
- **現在時間線** — 橘色垂直線，每分鐘自動更新位置
- **浪況** — 上方大字顯示現在浪高、浪級、風向風級；潮汐圖下方是未來 7 天的浪高圖（每 6 小時標浪高與風），跟潮汐圖同一條時間軸一起滑
- **PWA** — 可加入主畫面離線使用，service worker 快取靜態資源

## 專案結構

```
tide-pwa/
├── index.html         # 頁面骨架 + 樣式 + service worker 註冊
├── app.js             # 資料抓取、解析、Chart.js 繪圖邏輯
├── manifest.json      # PWA manifest（名稱、圖示、主題色）
├── service-worker.js  # 快取策略
├── icon-192.png       # PWA 圖示
├── icon-512.png
├── data/
│   └── tide.json      # 潮汐資料，由 GitHub Actions 每日產生
├── .github/workflows/
│   └── update-tide.yml
└── gas/
    └── Code.gs        # 舊版 GAS proxy（已停用，保留作備援）
```

無建置流程、無 npm 依賴。Chart.js 由 CDN 載入（jsDelivr）。

## 資料來源與架構

資料在**建置期**取得，執行期只讀靜態檔：

```
GitHub Actions（每日 cron）
   └→ 中央氣象署 API（只要 21 站，jq 瘦身）
       └→ commit data/tide.json
           └→ Pages CDN → 瀏覽器
```

前端**不持有任何 API 金鑰** — 金鑰存放於 GitHub Secrets，只在 Actions runner 內使用。使用的資料集為氣象署 **F-A0021-001**（潮汐預報）。

資料來源寫在 `app.js` 的 `API_URL`：

```js
const API_URL = "./data/tide.json";
```

### 浪況資料（Open-Meteo）

浪高與風力**由前端直接呼叫** [Open-Meteo](https://open-meteo.com/)，不經過 GitHub Actions：

| 項目 | API | 欄位 |
|------|-----|------|
| 浪高 | `marine-api.open-meteo.com/v1/marine` | `wave_height`（示性波高，公尺） |
| 風 | `api.open-meteo.com/v1/forecast` | `wind_speed_10m`、`wind_direction_10m`、`wind_gusts_10m`（m/s） |

- 免費、不用金鑰、有 CORS，所以可以從瀏覽器直接打。浪況變化快，每天抓一次太舊；直接呼叫每次打開都是最新，也不會讓 repo 每小時多一個 commit。
- 只取 7 天（`WAVE_FORECAST_DAYS`）：再往後約第 9 天起就沒有資料。
- 每站座標在 `STATION_COORDS`，Open-Meteo 會自動對到最近的海上格點（約 9 公里一格）。`新北市貢寮區` 靠岸的格點會被對到頭城外海，所以座標刻意往東移。
- 同一站 1 小時內不重抓（`WAVE_CACHE_MS`）；按「重新整理資料」會清掉重抓。
- 浪級用 WMO 海況表的公尺門檻（`WAVE_LEVELS`：0.1／0.5／1.25／2.5／4／6／9／14），風級用蒲福風級（`BEAUFORT_LIMITS`）。
- 這是外海模式預報，不是氣象署實測；近岸實際浪況可能不同，畫面上有註明。氣象署 API 只有浮標**實測**（O-B0075-001），沒有浪高**預報**。
- 抓不到時只會顯示「浪況資料暫時無法取得」並收起浪高圖，**潮汐照常顯示**。

### 為什麼不即時呼叫 API

實測三種做法的差距很大：

| 做法 | 延遲 | 傳輸量 |
|------|------|--------|
| GAS 轉發全部 266 站（舊版） | 23,000 ms | 4.8 MB |
| 氣象署 API 直連，全部 266 站 | 3,700 ms | 4.8 MB |
| 氣象署 API 直連，只取 21 站 | 593 ms | 387 KB |
| **靜態檔（現行）** | **~120 ms** | 269 KB |

兩個瓶頸疊加：舊版抓了 266 站卻只用 21 站（浪費 92% 傳輸量），且 GAS 轉發 4.8 MB 就要吃掉約 19 秒。潮汐是 32 天滾動預報、一天最多更新一次，預先產生成靜態檔最划算。

### 資料更新機制

`.github/workflows/update-tide.yml` 每日 21:00 UTC（台灣 05:00）執行，也可從 **Actions → Update tide data → Run workflow** 手動觸發。

流程為：呼叫氣象署 API（帶 `LocationName` 只取 21 站）→ **驗證** `success` 為 true 且站數為 21 → 用 `jq` 只保留 `app.js` 會用到的欄位（省 30%）→ 內容有變才 commit。

> 驗證步驟不可省略。若氣象署回傳錯誤或空資料，工作流程會中斷而非把壞檔案 commit 上去，`data/tide.json` 保留前一版可用資料。

設定 Secret：Repo **Settings → Secrets and variables → Actions → New repository secret**，名稱 `CWA_API_KEY`，值為[氣象署開放資料平臺](https://opendata.cwa.gov.tw/)申請的授權碼（格式 `CWA-XXXXXXXX-...`）。

> ⚠️ GitHub 規定 repo 連續 60 天無活動時會自動停用排程工作流程（bot commit 不一定計入）。若長期未手動推送，需留意 Actions 是否仍在執行。

### 舊版 GAS Proxy（已停用）

前一版透過 Google Apps Script 代為呼叫氣象署 API。**目前已不再使用**，但 GAS 部署可保留不刪，作為 Actions 故障時的手動備援。程式碼備份於 [`gas/Code.gs`](gas/Code.gs)：

```js
function doGet(e) {
  // 1. 從腳本屬性中讀取 API Key
  var apiKey = PropertiesService.getScriptProperties().getProperty('CWA_API_KEY');

  // 2. 準備氣象局 API 網址
  var url = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-A0021-001?Authorization=' + apiKey;

  try {
    // 3. 發送請求給氣象局
    var response = UrlFetchApp.fetch(url, {
      'method': 'get',
      'muteHttpExceptions': true
    });

    // 4. 直接將氣象局回傳的 JSON 丟回給前端
    return ContentService.createTextOutput(response.getContentText())
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    // 錯誤處理
    var errorJson = JSON.stringify({ error: error.toString() });
    return ContentService.createTextOutput(errorJson)
      .setMimeType(ContentService.MimeType.JSON);
  }
}
```

若要重新啟用作為備援：於 [script.google.com](https://script.google.com) 建立專案貼上程式碼 → **專案設定 → 指令碼屬性**新增 `CWA_API_KEY` → **部署為網頁應用程式**（執行身分：我；誰可以存取：**所有人**）→ 把產生的 `/exec` 網址填回 `app.js` 的 `API_URL`。

### 資料格式

`data/tide.json` 維持氣象署原始結構，`app.js` 依此路徑解析：

```
records.TideForecasts[]
  └── Location
       ├── LocationId / LocationName
       └── TimePeriods.Daily[]
            ├── Date        "YYYY-MM-DD"
            ├── TideRange   "大" | "中" | "小"
            └── Time[]
                 ├── DateTime     ISO 8601 (+08:00)
                 ├── Tide         "滿潮" | "乾潮" ...
                 └── TideHeights.AboveLocalMSL   單位 cm
```

潮高單位為公分，顯示時除以 100 換算為公尺。`app.js` 保留 `AboveLocalMSL` → `AboveTWD` → `AboveTWVD` → `AboveTWDV` → `AboveChartDatum` 的取用優先序，但工作流程已在瘦身時只保留 `AboveLocalMSL`，實際只會走第一順位。

「資料更新時間」取自 `data/tide.json` 回應的 `Last-Modified` 標頭，代表**資料產生時間**而非抓取時間。

## 部署（GitHub Pages）

專案透過 GitHub Pages 發布，推送至 `main` 分支即自動更新：

```bash
git add .
git commit -m "Update ..."
git push origin main
```

Pages 設定位於 repo 的 **Settings → Pages**，來源為 `main` 分支根目錄。部署通常在 1–2 分鐘內生效。

### ⚠️ 改動程式碼後務必更新快取版本

每次改 `app.js` / `index.html`，**兩個地方的版本號都要 +1，而且要一樣**：

```js
// service-worker.js
const CACHE_NAME = 'tide-pwa-vNN';
```

```html
<!-- index.html -->
<script src="app.js?v=NN"></script>
```

- `CACHE_NAME` 變更會讓裝置安裝新的 service worker，並在 `activate` 時清掉舊快取。忘了改的話，已安裝 PWA 的裝置可能一直用舊檔。
- `app.js?v=NN` 讓新頁面一定抓到同一版的程式。GitHub Pages 會讓瀏覽器把檔案暫存 10 分鐘（`max-age=600`），Safari 也會把程式留在記憶體裡。網址如果一樣，剛上線時可能**新頁面配舊程式，圖整張空白**（v16 上線時在 iPhone 模擬器實際發生過）。
- service worker 抓頁面、程式、潮汐資料時一律加 `cache: 'no-cache'`，每次先向伺服器確認（沒變只回 304）；安裝時用 `cache: 'reload'`，不會把暫存裡的舊檔存進新版快取。

### 快取策略

| 資源 | 策略 | 說明 |
|------|------|------|
| `index.html`、`app.js`、`data/tide.json`、頁面導航 | network-first（`no-cache`） | 每次先向伺服器確認最新版，離線才回退快取（`ignoreSearch`，`app.js?v=NN` 也對得到） |
| 其餘同源靜態資源（圖示、manifest） | cache-first | 圖示等不常變動 |
| 外部資源（Chart.js、Open-Meteo 浪況） | network-first | 離線時回退至上次成功的回應；錯誤回應不會蓋掉上次成功的資料 |

> `data/tide.json` 必須留在 network-first 名單（`service-worker.js` 的 `isCoreAsset`）。它是同源資源，一旦落入 cache-first 分支，裝置會永遠讀到舊資料直到版本號變更。

## 本機開發

Service worker 需要 HTTP 環境，不能直接開啟 `file://`：

```bash
# Python
python -m http.server 8000

# 或 Node
npx serve
```

然後開啟 http://localhost:8000

### 常用調整點

| 需求 | 位置 |
|------|------|
| 增減顯示的測站 | `app.js` `ALLOWED_STATION_KEYWORDS`（陣列順序即選單順序）**＋ `STATION_COORDS`（浪況座標）＋ workflow 的 `STATIONS` 與站數驗證**，三處都要改 |
| 波線／時間線／浪高線顏色 | `app.js` 開頭的 `BLUE_COLOR`、`GREEN_COLOR`、`ORANGE_COLOR`、`WAVE_COLOR` |
| 一天顯示的寬度 | `app.js` `WIDTH_PER_DAY` |
| 潮汐 Y 軸預設範圍 | `app.js` `suggestedMin` / `suggestedMax`（潮差大的測站會自動放大，留出標註的空間） |
| 圖上標註、刻度字級 | `app.js` `LABEL_FONT_PX`、`LABEL_LINE_HEIGHT`、`AXIS_FONT_PX` |
| 頁面字級（為戶外閱讀放大） | `index.html` `<style>` 區塊 |
| 浪況預報天數、重抓間隔 | `app.js` `WAVE_FORECAST_DAYS`、`WAVE_CACHE_MS` |

### 圖表的畫法（改圖之前先看）

- **圖只有螢幕那麼寬**：`#chartTrack` 撐出整個月的滑動距離，兩張圖放在 `#chartSticky`（`position: sticky`）黏在畫面上，滑動時 `syncView()` 算出看得到的時間範圍重畫。不要改回「整個月畫成一張 2 萬 px 寬的圖」：乘上手機的螢幕密度後超過 iPhone Safari 的畫布上限，整張圖會空白（iPhone 模擬器實測：原本 340px 高還畫得出來，加高到 420px 就空白）。
- **兩張圖時間對齊**靠三件事：同寬、同樣的 X 範圍、Y 軸固定寬度（`Y_AXIS_WIDTH`，`layout.autoPadding: false`）。
- **滑動時圖寬不能變**：X 軸的 `afterFit` 把 `paddingLeft` / `paddingRight` 設成 0。不設的話，Chart.js 會為了放下最邊緣的刻度字自動把圖往內縮，刻度字一進一出圖就忽寬忽窄，曲線和標註全部跟著跳（爸爸反映「字跑來跑去」就是這個）。
- **所有字都跟著時間軸一起移動**：標註置中在自己的點上（`layoutLabels()`），中浪／大浪字樣在每天 03:00，「浪況預報只有 7 天」在每天中午，到畫面邊緣就像一般捲動一樣被切掉。不要把字推進畫面或固定在畫面某處，滑動時會跟曲線分開走，看起來很亂。
- **標註不被遮住**：標註、橘線、中浪／大浪字樣都在 `afterDatasetsDraw` 畫，依註冊順序疊，標註在最上層並描白邊；滿潮寫在上方、乾潮寫在下方；`fitTideYRange()` 依資料最高／最低值放大 Y 軸，留出三行標註的空間。
- **不要開進場動畫**（`animation: false`）：動畫會蓋掉 `fitTideYRange()` 調整後的 Y 軸，曲線和標註會錯開。

除錯時建議在 DevTools → Application → Service Workers 勾選 **Update on reload**，避免被快取誤導。

## 疑難排解

**畫面顯示「潮汐資料更新失敗，請稍後再試」**

先在瀏覽器直接開啟 `https://<你的網址>/data/tide.json` 確認檔案本身正常：

| 狀況 | 原因 |
|------|------|
| 404 | `data/tide.json` 不存在 — Actions 從未成功執行過 |
| 檔案存在但日期是舊的 | 排程被停用或連續失敗，見 Actions 頁面的執行紀錄 |
| 檔案正常但畫面仍失敗 | 多為 service worker 快取問題，見下一則 |

Actions 若失敗，到 **Actions → Update tide data** 看是哪一步中斷。停在驗證步驟通常代表 `CWA_API_KEY` 未設定或已失效。

**資料很舊 / 改了程式碼但手機上沒更新** — `CACHE_NAME` 或 `index.html` 的 `app.js?v=` 忘了加版號，或 `data/tide.json` 被移出 network-first 名單。改完 push，再從裝置移除 PWA 重新加入主畫面。

**剛上線時圖整張空白，過幾分鐘自己好了** — 新頁面配到舊程式。檢查 `index.html` 的 `app.js?v=` 有沒有跟 `CACHE_NAME` 一起加版號。

**測站選單少了幾站** — 氣象署的 `LocationName` 用字若有異動（例如「台」與「臺」、「市」與「縣」），`ALLOWED_STATION_KEYWORDS` 的 `includes` 比對會**靜默失敗**，該站直接從選單消失而不會報錯。曾經發生過：`花蓮市吉安鄉` 實際應為 `花蓮縣吉安鄉`。

注意 `app.js` 與 `.github/workflows/update-tide.yml` **各有一份測站清單**，增減測站時兩邊都要改，否則 workflow 的站數驗證（`test "$COUNT" -eq 21`）會失敗。`app.js` 的 `STATION_COORDS` 也要加座標，否則該站會顯示「浪況資料暫時無法取得」。

**顯示「浪況資料暫時無法取得」** — Open-Meteo 連不上或該站沒有座標。潮汐不受影響。可在瀏覽器直接打開 `https://marine-api.open-meteo.com/v1/marine?latitude=25.16&longitude=121.78&hourly=wave_height` 確認服務是否正常。

## 授權

個人專案。潮汐資料版權屬中央氣象署所有。浪況與風力資料來自 [Open-Meteo.com](https://open-meteo.com/)，採 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授權，頁面上已標示來源。
