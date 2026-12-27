/* 育兒記錄 service worker v19
   - Push reminders (unchanged behaviour).
   - Network-first navigation so an installed home-screen app never
     sits on a stale cached build: every page load asks the network
     for fresh HTML first, and only falls back to cache offline. */
var CACHE_NAME = 'yu-er-ji-lu-v19';

self.addEventListener('install', function (event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE_NAME ? null : caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  var isNavigation = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').indexOf('text/html') !== -1;
  var isAppShell = /\/(index\.html)?$/.test(url.pathname) ||
    /\/sw\.js$/.test(url.pathname) ||
    /\/manifest\.json$/.test(url.pathname);

  if (!isNavigation && !isAppShell) return;

  event.respondWith(
    fetch(req, { cache: 'no-store' }).then(function (res) {
      if (res && res.ok && isNavigation) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put('./index.html', copy);
        }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match('./index.html', { ignoreSearch: true }).then(function (cached) {
        return cached || fetch(req);
      });
    })
  );
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  var title = data.title || '育兒記錄';
  var options = {
    body: data.body || '夠鐘餵奶啦',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: 'feed-reminder',
    renotify: true,
    data: { url: data.url || './' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) return list[i].focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
