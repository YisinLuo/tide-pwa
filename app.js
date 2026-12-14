// ====== 顏色設定（接近你照片的顏色） ======
const BLUE_COLOR = '#0066ff';   // 上升波線
const GREEN_COLOR = '#008000';  // 下降波線
const ORANGE_COLOR = '#ff8800'; // 現在時間線
const WAVE_COLOR = '#0f4c81';   // 浪高線（主題色，跟潮汐的藍綠分開）

// ====== 圖表字級（爸爸要字大一點） ======
const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
const AXIS_FONT_PX = 16;        // 座標軸刻度、提示框
const LABEL_FONT_PX = 18;       // 滿潮／乾潮、浪高標註
const LABEL_LINE_HEIGHT = 22;
const LABEL_GAP = 8;            // 標註文字跟點之間的距離
const Y_AXIS_WIDTH = 76;        // 兩張圖的 Y 軸固定同寬，時間才會上下對齊

Chart.defaults.font.family = FONT_FAMILY;
Chart.defaults.font.size = AXIS_FONT_PX;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// ====== API 設定 ======
// 由 .github/workflows/update-tide.yml 每日產生，只含下方 21 個測站
const API_URL = "./data/tide.json";

// 只顯示這些測站
const ALLOWED_STATION_KEYWORDS = [
  "基隆市中正區",
  "新北市貢寮區",
  "新北市金山區",
  "新北市淡水區",
  "桃園市新屋區",
  "新竹縣竹北市",
  "苗栗縣苑裡鎮",
  "臺中市清水區",
  "彰化縣鹿港鎮",
  "雲林縣四湖鄉",
  "嘉義縣東石鄉",
  "臺南市七股區",
  "臺南市安平區",
  "高雄市林園區",
  "屏東縣東港鎮",
  "屏東縣枋山鄉",
  "屏東縣恆春鎮",
  "臺東縣大武鄉",
  "臺東縣卑南鄉",
  "花蓮縣吉安鄉",
  "宜蘭縣頭城鎮"
];

// ====== 浪況設定（Open-Meteo，免費、不用金鑰，前端直接呼叫） ======
const MARINE_API = 'https://marine-api.open-meteo.com/v1/marine';
const WEATHER_API = 'https://api.open-meteo.com/v1/forecast';
const WAVE_FORECAST_DAYS = 7;          // 超過約 9 天就沒有資料，取 7 天
const WAVE_CACHE_MS = HOUR_MS;         // 同一站 1 小時內不重抓

// 每站一組海岸附近的座標，Open-Meteo 會自動對到最近的海上格點（約 9 公里一格）
// ⚠️ 增減測站時，這裡、ALLOWED_STATION_KEYWORDS、workflow 的 STATIONS 三處都要改
const STATION_COORDS = {
  "基隆市中正區": [25.16, 121.78],
  "新北市貢寮區": [25.04, 122.00], // 再靠岸會對到頭城外海，往東移才是東北角外海
  "新北市金山區": [25.23, 121.64],
  "新北市淡水區": [25.18, 121.41],
  "桃園市新屋區": [24.99, 121.02],
  "新竹縣竹北市": [24.86, 120.93],
  "苗栗縣苑裡鎮": [24.44, 120.63],
  "臺中市清水區": [24.27, 120.52],
  "彰化縣鹿港鎮": [24.08, 120.40],
  "雲林縣四湖鄉": [23.64, 120.17],
  "嘉義縣東石鄉": [23.45, 120.13],
  "臺南市七股區": [23.14, 120.07],
  "臺南市安平區": [22.99, 120.15],
  "高雄市林園區": [22.49, 120.39],
  "屏東縣東港鎮": [22.46, 120.44],
  "屏東縣枋山鄉": [22.26, 120.65],
  "屏東縣恆春鎮": [21.96, 120.74],
  "臺東縣大武鄉": [22.36, 120.90],
  "臺東縣卑南鄉": [22.73, 121.18],
  "花蓮縣吉安鄉": [23.96, 121.62],
  "宜蘭縣頭城鎮": [24.87, 121.85]
};

// 浪級（WMO 海況表的公尺門檻）：[未滿幾公尺, 名稱]
const WAVE_LEVELS = [
  [0.1, '微浪'],
  [0.5, '小浪'],
  [1.25, '輕浪'],
  [2.5, '中浪'],
  [4, '大浪'],
  [6, '巨浪'],
  [9, '狂浪'],
  [14, '狂濤'],
  [Infinity, '怒濤']
];

// 蒲福風級：各級風速上限 (m/s)，第 i 個是「未滿就算 i 級」
const BEAUFORT_LIMITS = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7, 37.0, 41.5, 46.2, 51.0, 56.1, 61.3];

const infoDiv = document.getElementById('info');
const statusDiv = document.getElementById('status');
const waveNowDiv = document.getElementById('waveNow');
const stationSelect = document.getElementById('stationSelect');
const refreshBtn = document.getElementById('refreshBtn');
const ctx = document.getElementById('tideChart').getContext('2d');
const waveCtx = document.getElementById('waveChart').getContext('2d');
const chartOuter = document.getElementById('chartOuter');
const chartTrack = document.getElementById('chartTrack');
const chartSticky = document.getElementById('chartSticky');
const waveContainer = document.getElementById('waveContainer');

// 一天在畫面上佔多寬；兩張圖只有螢幕寬，左右滑動時重畫看得到的那一段
const WIDTH_PER_DAY = 600; // ⭐ 你要一天顯示多少寬，就改這裡
const PX_PER_MS = WIDTH_PER_DAY / DAY_MS;
const CONTAINER_PADDING = 8;         // #chartContainer / #waveContainer 的 padding

let fullRange = null;                // 整份潮汐預報的時間範圍 { min, max }
let viewRange = null;                // 目前畫面上看得到的時間範圍 { min, max }
let tideChart = null;
let waveChart = null;
let locationsData = [];
let currentLocationId = null;
let lastUpdateTime = null;
let currentWave = null;              // 目前測站的浪況 { id, fetchedAt, hours }
const waveCache = new Map();         // 測站 id → 浪況

// ====== 工具函式 ======
function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatMonthDay(d) {
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}

function formatTime(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDateOnly(d) {
  const yyyy = d.getFullYear();
  const MM = pad2(d.getMonth() + 1);
  const dd = pad2(d.getDate());
  return `${yyyy}-${MM}-${dd}`;
}

function weekZh(d) {
  const w = ["日","一","二","三","四","五","六"];
  return w[d.getDay()];
}

function isHighTide(e) {
  if (!e.tide) return false;
  return e.tide.includes("滿潮") || e.tide.includes("高潮");
}

function isLowTide(e) {
  if (!e.tide) return false;
  return e.tide.includes("乾潮") || e.tide.includes("低潮");
}

function tideRangeToText(v) {
  // 你的資料 TideRange: "大" | "中" | "小"（也可能看到 "長" 或其他）
  if (!v) return "";
  if (v === "大") return "大潮";
  if (v === "中") return "中潮";
  if (v === "小") return "小潮";
  return `${v}潮`; // 保底
}

function waveLevelText(m) {
  return WAVE_LEVELS.find(([limit]) => m < limit)[1];
}

function beaufort(ms) {
  const i = BEAUFORT_LIMITS.findIndex(limit => ms < limit);
  return i === -1 ? BEAUFORT_LIMITS.length : i;
}

// 風「從哪個方向吹來」，8 個方位
function windDirZh(deg) {
  const dirs = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
  return dirs[Math.round(deg / 45) % 8];
}

function isMidnight(value) {
  if (value == null) return false;
  const d = new Date(value);
  return d.getHours() === 0 && d.getMinutes() === 0;
}

// 把幾行文字放進元素；每一段都不會被拆開，只會在段與段之間換行
function setLines(el, lines) {
  el.replaceChildren(...lines.map(({ className, parts }) => {
    const div = document.createElement('div');
    if (className) div.className = className;
    parts.forEach((part, i) => {
      if (i > 0) div.appendChild(document.createElement('wbr'));
      const span = document.createElement('span');
      span.className = 'nobr';
      span.textContent = part;
      div.appendChild(span);
    });
    return div;
  }));
}

// ====== 圖層順序 ======
// 曲線 → 橘色現在線 → 中浪／大浪分界線文字 → 標註文字 → 點開的提示框
// 三個插件都在 afterDatasetsDraw 畫（提示框在更後面的 afterDraw），同一層依註冊順序疊上去，
// 所以標註文字永遠在最上面，不會被橘線蓋住；也不會蓋住提示框。

// ====== 現在時間橘線插件 ======
const nowLinePlugin = {
  id: 'nowLine',
  afterDatasetsDraw(chart, args, options) {
    const xVal = options.xPosition;
    if (xVal == null) return;

    const { ctx, chartArea: { top, bottom } } = chart;
    const xScale = chart.scales.x;
    const x = xScale.getPixelForValue(xVal);

    // 不在範圍內就不畫
    if (x < chart.chartArea.left || x > chart.chartArea.right) return;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.lineWidth = 5;
    ctx.strokeStyle = ORANGE_COLOR;
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.restore();
  }
};

// ====== 標註文字插件（滿潮／乾潮、浪高共用） ======
// 每個標註：{ x, y, text, below }，below 為 true 時字寫在點的下方（乾潮用）

// 算出每個標註要畫在哪裡。ctx 要先設好字型；xPix / yPix 把時間、數值換成畫面位置
// 標註永遠置中在自己的點上，跟著曲線一起移動；滑到畫面邊緣時像一般捲動一樣被切掉一部分。
// （不要把字「推進」畫面：滑動時字會黏在邊緣、跟曲線分開走，看起來字在跑來跑去）
function layoutLabels(ctx, area, labels, lineHeight, xPix, yPix) {
  const items = [];
  labels.forEach(l => {
    const x = xPix(l.x);
    const lines = l.text.split('\n');
    const half = Math.max(...lines.map(s => ctx.measureText(s).width)) / 2 + 3;
    if (x + half < area.left || x - half > area.right) return; // 整段都在畫面外就不畫

    const y = yPix(l.y);
    const h = lines.length * lineHeight;
    const y0 = l.below ? y + LABEL_GAP : y - LABEL_GAP - h;
    items.push({ x, half, y, y0, y1: y0 + h, lines, below: !!l.below });
  });
  return items;
}

const tideLabelPlugin = {
  id: 'tideLabel',
  afterDatasetsDraw(chart, args, options) {
    const labels = (options && options.labels) || [];
    if (!labels.length) return;

    const fontPx = options.fontPx || 12;
    const lineHeight = options.lineHeight || 14;
    const { ctx } = chart;
    const xScale = chart.scales.x;
    const yScale = chart.scales.y;

    ctx.save();
    // 左右只畫在圖的範圍內，滑動時不會蓋到左邊的刻度
    const { chartArea } = chart;
    ctx.beginPath();
    ctx.rect(chartArea.left, 0, chartArea.right - chartArea.left, chart.height);
    ctx.clip();
    ctx.textAlign = 'center';
    ctx.font = `${fontPx}px ${FONT_FAMILY}`;
    // 字的外圍描一圈白邊，壓到曲線或格線時還是看得清楚
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.fillStyle = '#000000';

    const items = layoutLabels(ctx, chartArea, labels, lineHeight,
      v => xScale.getPixelForValue(v), v => yScale.getPixelForValue(v));

    items.forEach(({ x, y, lines, below }) => {
      lines.forEach((line, i) => {
        let lineY;
        if (below) {
          ctx.textBaseline = 'top';
          lineY = y + LABEL_GAP + i * lineHeight;
        } else {
          ctx.textBaseline = 'bottom';
          lineY = y - LABEL_GAP - (lines.length - 1 - i) * lineHeight;
        }
        ctx.strokeText(line, x, lineY);
        ctx.fillText(line, x, lineY);
      });
    });

    ctx.restore();
  }
};

// ====== 浪高圖：中浪、大浪分界線 ======
const WAVE_LEVEL_LINES = [[1.25, '中浪'], [2.5, '大浪']];

const waveLevelLinePlugin = {
  id: 'waveLevelLines',
  // 虛線畫在曲線下面
  beforeDatasetsDraw(chart, args, options) {
    if (!options || !options.show) return;
    const { ctx, chartArea } = chart;
    const yScale = chart.scales.y;

    ctx.save();
    ctx.strokeStyle = 'rgba(200,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 6]);
    WAVE_LEVEL_LINES.forEach(([m]) => {
      const y = yScale.getPixelForValue(m);
      if (y < chartArea.top || y > chartArea.bottom) return;
      ctx.beginPath();
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
    });
    ctx.restore();
  },
  // 名稱寫在每天 03:00（剛好在 00 點和 06 點的標註中間），滑到哪裡都看得到
  // 預報結束後的空白處寫「浪況預報只有 7 天」
  afterDatasetsDraw(chart, args, options) {
    if (!options || !options.show) return;
    const { ctx, chartArea } = chart;
    const xScale = chart.scales.x;
    const yScale = chart.scales.y;
    const lastT = options.lastT;

    ctx.save();
    // 字只畫在圖的範圍內，到邊緣像一般捲動一樣被切掉
    ctx.beginPath();
    ctx.rect(chartArea.left, 0, chartArea.right - chartArea.left, chart.height);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.textAlign = 'center';

    // 浪高標註會畫在哪裡（跟標註插件同一套算法），「中浪」「大浪」碰到就不寫，不要疊字
    const labelOpts = chart.options.plugins.tideLabel || {};
    ctx.font = `${labelOpts.fontPx || 12}px ${FONT_FAMILY}`;
    const labelBoxes = layoutLabels(ctx, chartArea, labelOpts.labels || [], labelOpts.lineHeight || 14,
      v => xScale.getPixelForValue(v), v => yScale.getPixelForValue(v));

    ctx.font = `bold ${AXIS_FONT_PX}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(200,0,0,0.85)';
    WAVE_LEVEL_LINES.forEach(([m, name]) => {
      const y = yScale.getPixelForValue(m);
      if (y < chartArea.top || y > chartArea.bottom) return;
      const half = ctx.measureText(name).width / 2 + 3;
      const d = new Date(xScale.min);
      d.setHours(0, 0, 0, 0);
      for (; d.getTime() <= xScale.max; d.setDate(d.getDate() + 1)) {
        const t = d.getTime() + 3 * HOUR_MS;
        if (lastT != null && t > lastT) break;
        const x = xScale.getPixelForValue(t);
        if (x + half < chartArea.left || x - half > chartArea.right) continue;
        // 跟標註的相對位置是固定的，所以會不會撞到也是固定的，滑動時不會忽隱忽現
        const hit = labelBoxes.some(b =>
          x - half < b.x + b.half && b.x - b.half < x + half && y - 3 - AXIS_FONT_PX < b.y1 && b.y0 < y - 3);
        if (hit) continue;
        ctx.strokeText(name, x, y - 3);
        ctx.fillText(name, x, y - 3);
      }
    });

    // 寫在預報結束後每天中午的位置，跟著時間軸一起移動（不要固定在空白處正中間，滑動時會亂跑）
    if (lastT != null) {
      ctx.font = `${AXIS_FONT_PX * 1.6}px ${FONT_FAMILY}`;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#888888';
      const noteY = (chartArea.top + chartArea.bottom) / 2;
      const d = new Date(Math.max(lastT + 6 * HOUR_MS, xScale.min - DAY_MS));
      d.setHours(12, 0, 0, 0);
      if (d.getTime() < lastT + 6 * HOUR_MS) d.setDate(d.getDate() + 1);
      for (; d.getTime() <= xScale.max + DAY_MS; d.setDate(d.getDate() + 1)) {
        ctx.fillText(`浪況預報只有 ${WAVE_FORECAST_DAYS} 天`, xScale.getPixelForValue(d.getTime()), noteY);
      }
    }
    ctx.restore();
  }
};

Chart.register(nowLinePlugin, waveLevelLinePlugin, tideLabelPlugin);

// ====== 兩張圖共用的時間軸：每 6 小時一格，0 點標日期 ======
function sixHourTicks(min, max) {
  const ticks = [];
  const d = new Date(min);
  d.setMinutes(0, 0, 0);
  d.setHours(Math.ceil(d.getHours() / 6) * 6);
  while (d.getTime() < min) d.setHours(d.getHours() + 6);
  while (d.getTime() <= max) {
    ticks.push({ value: d.getTime() });
    d.setHours(d.getHours() + 6);
  }
  return ticks;
}

function timeAxisOptions(min, max, showTitle) {
  return {
    type: 'linear',
    min,
    max,
    title: { display: showTitle, text: '日期 / 時間' },
    afterBuildTicks: axis => {
      axis.ticks = sixHourTicks(axis.min, axis.max);
    },
    // Chart.js 會為了放下最左、最右的刻度字，自動把圖往內縮。
    // 滑動時刻度字一進一出，圖就忽寬忽窄，曲線和標註全部跟著跳（爸爸說的「字跑來跑去」）。
    // 固定不縮：刻度字到邊緣就像一般捲動一樣被切掉。
    afterFit: axis => {
      axis.paddingLeft = 0;
      axis.paddingRight = 0;
    },
    ticks: {
      autoSkip: false,
      maxRotation: 0,
      callback: value => {
        const d = new Date(value);
        return d.getHours() === 0 ? `${formatMonthDay(d)}(${weekZh(d)})` : `${pad2(d.getHours())}:00`;
      },
      font: c => ({
        size: AXIS_FONT_PX,
        weight: isMidnight(c.tick && c.tick.value) ? 'bold' : 'normal'
      })
    },
    grid: {
      color: c => (isMidnight(c.tick && c.tick.value) ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.08)'),
      lineWidth: c => (isMidnight(c.tick && c.tick.value) ? 1.5 : 1)
    }
  };
}

// Y 軸固定寬度，兩張圖的時間才會上下對齊
function fixedWidthY(axis) {
  axis.width = Y_AXIS_WIDTH;
}

// 左右不留自動邊距，畫面寬度就完全由 Y 軸寬度＋時間決定
const ALIGNED_LAYOUT = { autoPadding: false, padding: { left: 0, right: 0, top: 4, bottom: 4 } };

// ====== 解析：直接走 Daily[]，把 TideRange 帶到每個 Time[] ======
function collectTideEventsFromDaily(forecastObj) {
  const result = [];

  const daily = forecastObj?.Location?.TimePeriods?.Daily || [];
  daily.forEach(day => {
    const tideRange = day.TideRange || ""; // "大" | "中" | "小"
    const dateStr = day.Date || "";        // "YYYY-MM-DD"
    const timeArr = day.Time || [];

    timeArr.forEach(t => {
      const dt = t.DateTime;
      const tide = t.Tide || "";

      const h =
        t?.TideHeights?.AboveLocalMSL ??
        t?.TideHeights?.AboveTWD ??
        t?.TideHeights?.AboveTWVD ??
        t?.TideHeights?.AboveTWDV ??
        t?.TideHeights?.AboveChartDatum;

      if (dt && h !== undefined && h !== null && h !== "") {
        result.push({
          dateTime: dt,                 // ISO with +08:00
          tide,
          height: Number(h),            // cm (AboveLocalMSL 是 Integer, 單位 cm)
          tideRange,                    // "大"/"中"/"小"
          date: dateStr                 // "YYYY-MM-DD"
        });
      }
    });
  });

  result.sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
  return result;
}

// ====== 抓資料 ======
async function fetchTideData() {
  statusDiv.textContent = "正在更新潮汐資料...";
  try {
    const res = await fetch(API_URL, { cache: 'no-cache' });
    const data = await res.json();

    // 靜態檔的 Last-Modified 才是資料產生時間；抓取時間沒有參考價值
    const lastModified = res.headers.get('Last-Modified');
    lastUpdateTime = lastModified ? new Date(lastModified) : new Date();

    const forecasts = data?.records?.TideForecasts || [];
    if (!forecasts.length) throw new Error("TideForecasts 為空");

    locationsData = forecasts.map(f => {
      const loc = f.Location || {};
      const name = loc.LocationName || loc.LocationId || "";
      return {
        id: loc.LocationId || loc.LocationName,
        name,
        events: collectTideEventsFromDaily(f)
      };
    })
    .filter(l => l.events.length > 0)
    .filter(l => ALLOWED_STATION_KEYWORDS.some(k => l.name.includes(k)));

    if (!locationsData.length) {
      throw new Error("沒有解析到任何指定測站的潮汐事件");
    }

    // 依你指定的順序排序
    const orderOf = (name) => {
      const idx = ALLOWED_STATION_KEYWORDS.findIndex(k => name.includes(k));
      return idx === -1 ? 999 : idx;
    };
    locationsData.sort((a, b) => orderOf(a.name) - orderOf(b.name));

    updateStationSelect();

    drawCurrentLocation();

  } catch (err) {
    console.error(err);
    infoDiv.textContent = "目前無法取得資料。";
    statusDiv.textContent = "潮汐資料更新失敗，請稍後再試。";
  }
}

// ====== 更新測站選單 ======
function updateStationSelect() {
  stationSelect.innerHTML = "";

  locationsData.forEach(loc => {
    const opt = document.createElement('option');
    opt.value = loc.id;
    opt.textContent = loc.name;
    stationSelect.appendChild(opt);
  });

  if (!currentLocationId && locationsData.length) {
    currentLocationId = locationsData[0].id;
  }
  if (currentLocationId) {
    stationSelect.value = currentLocationId;
  }
}

// ====== 潮汐圖的 Y 軸範圍：上下留出標註文字的空間，字才不會超出圖框 ======
function fitTideYRange(chart, minM, maxM) {
  const plotH = chart.chartArea.bottom - chart.chartArea.top;
  const need = LABEL_GAP + 3 * LABEL_LINE_HEIGHT + 6; // 三行標註佔的高度 (px)
  if (plotH <= need * 2) return;

  let lo = Math.min(-2.5, minM);
  let hi = Math.max(2.0, maxM);
  for (let i = 0; i < 30; i++) {
    const mPerPx = (hi - lo) / plotH;
    lo = Math.min(-2.5, minM - need * mPerPx);
    hi = Math.max(2.0, maxM + need * mPerPx);
  }
  chart.options.scales.y.min = Math.floor(lo * 2) / 2;
  chart.options.scales.y.max = Math.ceil(hi * 2) / 2;
  chart.update('none');
}

// ====== 畫圖：整個月，但畫面只看到約一天，靠水平滑動 ======
function drawCurrentLocation() {
  if (!locationsData.length) return;

  const loc = locationsData.find(l => l.id === currentLocationId) || locationsData[0];
  currentLocationId = loc.id;
  const events = loc.events;

  if (!events.length) {
    infoDiv.textContent = `測站：${loc.name}（沒有可用的潮汐資料）`;
    if (tideChart) tideChart.destroy();
    return;
  }

  const firstDate = new Date(events[0].dateTime);
  const lastDate = new Date(events[events.length - 1].dateTime);

  // 測站名稱上面的選單已經有，這裡只寫預報期間，日期不拆行
  setLines(infoDiv, [{ parts: ['潮汐預報 ', `${formatMonthDay(firstDate)} ～ ${formatMonthDay(lastDate)}`] }]);

  const dataPoints = [];
  const tideLabels = [];
  const timeStamps = [];
  const pointRadius = [];
  const pointBackgroundColor = [];

  events.forEach(e => {
    const dt = new Date(e.dateTime);
    const t = dt.getTime();
    const heightM = e.height / 100.0;

    timeStamps.push(t);
    dataPoints.push({ x: t, y: heightM });

    const high = isHighTide(e);
    const low = isLowTide(e);

    if (high || low) {
      pointRadius.push(5);
      pointBackgroundColor.push(high ? BLUE_COLOR : GREEN_COLOR);

      // 註記文字：第一行 大/中/小潮；第二行高度；第三行 日期(星期) 時間 滿/乾潮
      const tideRangeText = tideRangeToText(e.tideRange);
      const dateStr = formatMonthDay(dt);
      const timeStr = formatTime(dt);
      const w = weekZh(dt);

      const line1 = tideRangeText ? tideRangeText : ""; // 大潮/中潮/小潮
      const line2 = `${heightM.toFixed(2)}m`;
      const line3 = `${dateStr}(${w}) ${timeStr} ${e.tide}`;

      const text = tideRangeText ? `${line1}\n${line2}\n${line3}` : `${line2}\n${line3}`;

      tideLabels.push({
        x: t,
        y: heightM,
        text,
        below: low   // 乾潮寫在點的下方，不壓到曲線
      });
    } else {
      pointRadius.push(0);
      pointBackgroundColor.push('rgba(0,0,0,0)');
    }
  });

  // X 軸範圍（左右留 12 小時）
  const minT = Math.min(...timeStamps);
  const maxT = Math.max(...timeStamps);
  const marginMs = 12 * HOUR_MS;
  const xMin = minT - marginMs;
  const xMax = maxT + marginMs;

  fullRange = { min: xMin, max: xMax };
  layoutTrack();
  const firstView = viewAt(chartOuter.scrollLeft);

  if (tideChart) tideChart.destroy();

  tideChart = new Chart(ctx, {
    type: 'line',
    data: {
      datasets: [{
        label: '潮高 (m)',
        data: dataPoints,
        tension: 0.4,
        fill: false,
        borderWidth: 3.5,
        pointRadius: pointRadius,
        pointBackgroundColor: pointBackgroundColor,
        pointHitRadius: 6,
        segment: {
          borderColor: seg => {
            const p0 = seg.p0.parsed;
            const p1 = seg.p1.parsed;
            if (!p0 || !p1) return BLUE_COLOR;
            return (p1.y >= p0.y) ? BLUE_COLOR : GREEN_COLOR;
          }
        }
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,   // 不要進場動畫：圖很寬，手機畫動畫會卡；而且動畫會蓋掉後面調整的 Y 軸範圍
      parsing: false,
      layout: ALIGNED_LAYOUT,
      scales: {
        x: timeAxisOptions(firstView.min, firstView.max, true),
        y: {
          title: { display: true, text: '潮高 (m)' },
          ticks: { callback: v => Number(v).toFixed(2) },
          suggestedMin: -2.5,
          suggestedMax: 2.0,
          afterFit: fixedWidthY,
          grid: {
            color: g => (g.tick.value === 0 ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.08)'),
            lineWidth: g => (g.tick.value === 0 ? 1.5 : 0.5)
          }
        }
      },
      plugins: {
        legend: { display: false },
        nowLine: { xPosition: null },
        tideLabel: { labels: tideLabels, fontPx: LABEL_FONT_PX, lineHeight: LABEL_LINE_HEIGHT },
        tooltip: {
          callbacks: {
            label: c => {
              const d = new Date(c.parsed.x);
              const tStr = `${formatDateOnly(d)}(${weekZh(d)}) ${formatTime(d)}`;
              return `${tStr}： ${c.parsed.y.toFixed(2)} m`;
            }
          }
        }
      }
    }
  });

  const heights = events.map(e => e.height / 100);
  fitTideYRange(tideChart, Math.min(...heights), Math.max(...heights));

  updateNowLine(true);
  scrollToNow();
  loadWaveForCurrent();
}

// ====== 左右滑動 ======
// 外框 #chartTrack 撐出整個月的滑動距離；兩張圖黏在畫面上（只有螢幕寬），
// 滑動時把看得到的時間範圍算出來重畫。整個月畫成一張大圖的話，iPhone 會超過畫布上限而空白。

// 圖裡畫曲線的寬度（扣掉外框 padding 與 Y 軸）
function plotWidth() {
  return chartOuter.clientWidth - 2 * CONTAINER_PADDING - Y_AXIS_WIDTH;
}

function layoutTrack() {
  if (!fullRange) return;
  const w = chartOuter.clientWidth;
  chartSticky.style.width = w + 'px';
  const span = (fullRange.max - fullRange.min) * PX_PER_MS;
  chartTrack.style.width = Math.max(w, w + span - plotWidth()) + 'px';
}

function viewAt(scrollLeft) {
  const min = fullRange.min + scrollLeft / PX_PER_MS;
  return { min, max: min + plotWidth() / PX_PER_MS };
}

function syncView() {
  if (!fullRange) return;
  viewRange = viewAt(chartOuter.scrollLeft);
  [tideChart, waveChart].forEach(chart => {
    if (!chart) return;
    chart.options.scales.x.min = viewRange.min;
    chart.options.scales.x.max = viewRange.max;
    chart.update('none');
  });
}

let syncQueued = false;
chartOuter.addEventListener('scroll', () => {
  if (syncQueued) return;
  syncQueued = true;
  requestAnimationFrame(() => {
    syncQueued = false;
    syncView();
  });
}, { passive: true });

window.addEventListener('resize', () => {
  layoutTrack();
  syncView();
});

// 打開或換站時，把橘色現在線捲到畫面左邊約 1/4 處
function scrollToNow() {
  if (!fullRange) return;
  const target = (Date.now() - fullRange.min) * PX_PER_MS - plotWidth() * 0.25;
  chartOuter.scrollLeft = Math.max(0, target);
  syncView();
}

// ====== 浪況：抓資料 ======
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Open-Meteo 回傳台灣時間但沒有時區，例如 "2026-12-12T00:00"
function parseTaipeiTime(s) {
  return new Date(`${s}:00+08:00`).getTime();
}

async function fetchWaveData(loc) {
  const cached = waveCache.get(loc.id);
  if (cached && Date.now() - cached.fetchedAt < WAVE_CACHE_MS) return cached;

  const key = Object.keys(STATION_COORDS).find(k => loc.name.includes(k));
  if (!key) throw new Error(`沒有 ${loc.name} 的座標`);
  const [lat, lon] = STATION_COORDS[key];

  const common = `latitude=${lat}&longitude=${lon}&timezone=Asia%2FTaipei&forecast_days=${WAVE_FORECAST_DAYS}`;
  const [marine, weather] = await Promise.all([
    fetchJson(`${MARINE_API}?${common}&hourly=wave_height`),
    fetchJson(`${WEATHER_API}?${common}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=ms`)
  ]);

  // 兩支 API 都是逐時，用時間字串對齊
  const windByTime = new Map();
  weather.hourly.time.forEach((t, i) => {
    windByTime.set(t, {
      speed: weather.hourly.wind_speed_10m[i],
      dir: weather.hourly.wind_direction_10m[i],
      gust: weather.hourly.wind_gusts_10m[i]
    });
  });

  const hours = [];
  marine.hourly.time.forEach((t, i) => {
    const wave = marine.hourly.wave_height[i];
    if (wave == null) return;
    const w = windByTime.get(t) || {};
    hours.push({
      t: parseTaipeiTime(t),
      wave,
      windMs: w.speed ?? null,
      windDir: w.dir ?? null,
      gustMs: w.gust ?? null
    });
  });
  if (!hours.length) throw new Error('浪況資料為空');

  const result = { id: loc.id, fetchedAt: Date.now(), hours };
  waveCache.set(loc.id, result);
  return result;
}

async function loadWaveForCurrent() {
  const loc = locationsData.find(l => l.id === currentLocationId);
  if (!loc) return;

  if (!currentWave || currentWave.id !== loc.id) {
    currentWave = null;
    setLines(waveNowDiv, [{ className: 'wind-line', parts: ['浪況載入中…'] }]);
  }

  try {
    const data = await fetchWaveData(loc);
    if (loc.id !== currentLocationId) return; // 等資料的時候已經換站了
    currentWave = data;
    drawWaveChart(data);
    renderWaveNow();
  } catch (err) {
    console.error(err);
    if (loc.id !== currentLocationId) return;
    currentWave = null;
    if (waveChart) { waveChart.destroy(); waveChart = null; }
    waveContainer.style.display = 'none';
    setLines(waveNowDiv, [{ className: 'wind-line', parts: ['浪況資料暫時無法取得'] }]);
  }
}

// ====== 現在浪況（大字） ======
function renderWaveNow() {
  if (!currentWave) return;
  const now = Date.now();
  const h = currentWave.hours.reduce((best, x) =>
    Math.abs(x.t - now) < Math.abs(best.t - now) ? x : best);

  if (Math.abs(h.t - now) > 90 * 60 * 1000) {
    setLines(waveNowDiv, [{ className: 'wind-line', parts: ['沒有現在的浪況資料'] }]);
    return;
  }

  const lines = [{
    className: 'wave-line',
    parts: ['現在浪高 ', `${h.wave.toFixed(1)} 公尺`, `（${waveLevelText(h.wave)}）`]
  }];
  if (h.windMs != null && h.windDir != null) {
    const parts = [`${windDirZh(h.windDir)}風 `, `${beaufort(h.windMs)} 級`];
    if (h.gustMs != null) parts.push(`，陣風 ${beaufort(h.gustMs)} 級`);
    lines.push({ className: 'wind-line', parts });
  }
  setLines(waveNowDiv, lines);
}

// ====== 浪高圖：跟潮汐圖同一條時間軸、同寬，滑動時一起重畫 ======
function drawWaveChart(data) {
  if (!tideChart || !fullRange || !viewRange) return;

  const hours = data.hours.filter(h => h.t >= fullRange.min && h.t <= fullRange.max);
  if (!hours.length) {
    waveContainer.style.display = 'none';
    return;
  }
  waveContainer.style.display = '';

  const points = hours.map(h => ({ x: h.t, y: h.wave }));
  const labelHours = hours.filter(h => new Date(h.t).getHours() % 6 === 0);
  const labels = labelHours.map(h => {
    let text = `${h.wave.toFixed(1)}m`;
    if (h.windMs != null && h.windDir != null) {
      text += `\n${windDirZh(h.windDir)}${beaufort(h.windMs)}級`;
    }
    return { x: h.t, y: h.wave, text };
  });
  const labelTimes = new Set(labelHours.map(h => h.t));

  const maxWave = Math.max(...hours.map(h => h.wave));
  const yMax = Math.max(3, Math.ceil((maxWave + 0.5) * 2) / 2);

  if (waveChart) waveChart.destroy();

  waveChart = new Chart(waveCtx, {
    type: 'line',
    data: {
      datasets: [{
        label: '浪高 (m)',
        data: points,
        tension: 0.3,
        fill: 'origin',
        backgroundColor: 'rgba(15,76,129,0.12)',
        borderColor: WAVE_COLOR,
        borderWidth: 3.5,
        pointRadius: points.map(p => (labelTimes.has(p.x) ? 5 : 0)),
        pointBackgroundColor: WAVE_COLOR,
        pointHitRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,   // 不要進場動畫：圖很寬，手機畫動畫會卡；而且動畫會蓋掉後面調整的 Y 軸範圍
      parsing: false,
      // 上方留兩行標註的高度
      layout: { ...ALIGNED_LAYOUT, padding: { ...ALIGNED_LAYOUT.padding, top: LABEL_GAP + 2 * LABEL_LINE_HEIGHT + 6 } },
      scales: {
        x: timeAxisOptions(viewRange.min, viewRange.max, false),
        y: {
          title: { display: true, text: '浪高 (m)' },
          min: 0,
          max: yMax,
          ticks: { stepSize: 0.5, callback: v => Number(v).toFixed(1) },
          afterFit: fixedWidthY,
          grid: { color: 'rgba(0,0,0,0.08)', lineWidth: 0.5 }
        }
      },
      plugins: {
        legend: { display: false },
        nowLine: { xPosition: null },
        waveLevelLines: { show: true, lastT: hours[hours.length - 1].t },
        tideLabel: { labels, fontPx: LABEL_FONT_PX, lineHeight: LABEL_LINE_HEIGHT },
        tooltip: {
          callbacks: {
            label: c => {
              const d = new Date(c.parsed.x);
              const h = hours[c.dataIndex];
              const tStr = `${formatDateOnly(d)}(${weekZh(d)}) ${formatTime(d)}`;
              let s = `${tStr}： 浪高 ${c.parsed.y.toFixed(1)} m（${waveLevelText(c.parsed.y)}）`;
              if (h && h.windMs != null && h.windDir != null) {
                s += `，${windDirZh(h.windDir)}風 ${beaufort(h.windMs)} 級`;
              }
              return s;
            }
          }
        }
      }
    }
  });

  updateNowLine(false);
}

// ====== 更新現在時間線（毫秒） ======
function updateNowLine(updateText = false) {
  const now = new Date();
  const nowMs = now.getTime();

  [tideChart, waveChart].forEach(chart => {
    if (!chart) return;
    chart.options.plugins.nowLine.xPosition = nowMs;
    chart.update('none');
  });

  if (updateText) {
    const lines = [];
    if (lastUpdateTime) {
      lines.push({ parts: ['資料更新：', `${formatMonthDay(lastUpdateTime)} ${formatTime(lastUpdateTime)}`] });
    }
    lines.push({ parts: ['現在時間：', formatTime(now)] });
    setLines(statusDiv, lines);
    renderWaveNow();
  }
}

// ====== 事件 ======
stationSelect.addEventListener('change', () => {
  currentLocationId = stationSelect.value;
  drawCurrentLocation();
});

refreshBtn.addEventListener('click', () => {
  waveCache.clear();
  fetchTideData();
});

setInterval(() => {
  updateNowLine(true);
  // 浪況超過 1 小時就重抓
  if (currentWave && Date.now() - currentWave.fetchedAt > WAVE_CACHE_MS) {
    loadWaveForCurrent();
  }
}, 60 * 1000);

// ====== 初始化 ======
window.addEventListener('load', () => {
  fetchTideData();
});
