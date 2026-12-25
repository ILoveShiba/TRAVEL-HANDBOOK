// 極輕量 PWA Service Worker：僅提供 Android Chrome 一鍵安裝門檻，不攔截快取避免改版殘留舊畫面
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
