// 版本號：每次改 app.js / index.html 都要 +1，index.html 裡 app.js?v= 的數字也要一起改
const CACHE_NAME = 'tide-pwa-v17';
const STATIC_ASSETS = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  './data/tide.json',
  './icon-192.png',
  './icon-512.png'
];

const isNavigationRequest = request => {
  return request.mode === 'navigate' || request.destination === 'document';
};

const isCoreAsset = url => {
  return url.pathname === '/' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/app.js') ||
    url.pathname.endsWith('/data/tide.json');
};

self.addEventListener('install', event => {
  // cache: 'reload' 跳過瀏覽器暫存直接向伺服器拿；
  // 不然剛上線時，可能把暫存裡的舊檔存進新版快取
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      cache.addAll(STATIC_ASSETS.map(url => new Request(url, { cache: 'reload' })))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// 頁面、程式、潮汐資料：每次都先向伺服器確認有沒有新版，離線才用快取。
// GitHub Pages 會讓瀏覽器把檔案暫存 10 分鐘（max-age=600），
// 不加 no-cache 的話，剛上線時可能拿到新頁面配舊程式，圖會整張空白。
// 檔案沒變時伺服器只回 304，不會重新下載。
function networkFirstFresh(event) {
  const request = new Request(event.request, { cache: 'no-cache' });
  return fetch(request)
    .then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
      }
      return response;
    })
    // app.js?v=17 之類的網址，離線時也要對到快取裡的 app.js
    .catch(() => caches.match(event.request, { ignoreSearch: true }));
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  if (url.origin === location.origin) {
    if (isCoreAsset(url) || isNavigationRequest(event.request)) {
      event.respondWith(networkFirstFresh(event));
    } else {
      // 其餘靜態資源：cache-first
      event.respondWith(
        caches.match(event.request).then(cached => cached || fetch(event.request))
      );
    }
  } else {
    // 外部資源（Chart.js、Open-Meteo 浪況）→ 網路優先，離線時才用 cache
    event.respondWith(
      fetch(event.request)
        .then(response => {
          // 錯誤回應（例如 Open-Meteo 暫時故障）不要蓋掉上次成功的資料；
          // Chart.js 是 <script> 載入的 opaque 回應，看不到狀態碼，照樣存
          if (response.ok || response.type === 'opaque') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
