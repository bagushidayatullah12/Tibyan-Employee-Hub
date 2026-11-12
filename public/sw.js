// public/sw.js
// Production PWA Service Worker for Tibyan Employee Hub
// Features: App Shell Cache, Push Notification Event Listener, Clean Update Handling, Offline Fallback & Runtime Asset Caching

const CACHE_NAME = 'tibyan-hub-shell-v7';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/tibyan-icon-192.png',
  '/tibyan-icon-512.png',
  '/tibyan-icon.svg',
  '/tibyan-badge-96.png',
  '/tibyan-badge.svg',
  '/fonts/cairo-arabic-var.woff2',
  '/fonts/cairo-latin-ext-var.woff2',
  '/fonts/cairo-latin-var.woff2',
  '/fonts/plus-jakarta-sans-latin-ext-var.woff2',
  '/fonts/plus-jakarta-sans-latin-var.woff2',
];

// Install: pre-cache application shell and activate new version immediately
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {
        // Non-blocking in dev
      });
    })
  );
});

// Activate: clean up outdated caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Message handler for user-initiated update prompt
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Fetch: network first with offline shell fallback and runtime asset caching
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Google Fonts caching & offline fallback
  const isGoogleFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (isGoogleFont) {
    event.respondWith(
      caches.open('tibyan-fonts-v1').then((cache) => {
        return cache.match(event.request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(event.request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => {
              return new Response('/* Google Fonts offline fallback */', {
                status: 200,
                headers: { 'Content-Type': 'text/css' },
              });
            });
        });
      })
    );
    return;
  }

  // On localhost/development, never intercept fetch requests to keep Vite HMR and dev server clean
  if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') {
    return;
  }

  // Ignore chrome-extension or external origin requests
  if (!event.request.url.startsWith(self.location.origin)) return;

  // Never intercept Vite internal dev assets, node_modules, workers, or API requests
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.includes('node_modules') ||
    url.pathname.startsWith('/workers/') ||
    url.pathname.startsWith('/rest/v1') ||
    url.pathname.startsWith('/auth/v1') ||
    url.pathname.startsWith('/api')
  ) {
    return;
  }

  // 1. Navigation requests (HTML pages / SPA route refresh & deep links)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          // If network returns a valid 200 response, update /index.html in cache and return
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/index.html', responseClone);
            });
            return networkResponse;
          }
          // If server returns 404, 500, or any non-OK status, fallback to cached index.html
          return caches.match('/index.html').then((cached) => cached || networkResponse);
        })
        .catch(() => {
          // Offline / network failure: serve cached app shell
          return caches.match('/index.html').then((cached) => {
            return cached || caches.match('/');
          });
        })
    );
    return;
  }

  // 2. Static Assets & files (JS, CSS, SVGs, images, fonts)
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          return new Response('Offline', { status: 503, statusText: 'Offline Service' });
        });
      })
  );
});

// Web Push event listener
self.addEventListener('push', (event) => {
  let data = {
    title: 'Tibyan Employee Hub',
    body: 'Anda memiliki notifikasi baru dari Yayasan.',
    icon: '/tibyan-icon-192.png',
    data: { url: '/' },
  };

  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data.body = event.data.text();
    }
  }

  const notificationTag = data.tag || (data.id ? `tibyan-${data.id}` : `tibyan-${Date.now()}`);
  const targetUrl = data.url || data.action_url || (data.data && data.data.url) || '/';

  const pushHandlingPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clientList) => {
      const hasVisibleClient = clientList.some(
        (c) => c.visibilityState === 'visible' || c.focused
      );

      // When the screen is locked/sleeping (no visible active client), requireInteraction keeps
      // the lockscreen attention active and issues an urgent heads-up alert.
      const options = {
        body: data.body,
        icon: data.icon || '/tibyan-icon-192.png',
        badge: '/tibyan-badge-96.png',
        tag: notificationTag,
        data: {
          url: targetUrl,
          id: data.id,
          event_type: data.event_type,
        },
        renotify: true,
        requireInteraction: !hasVisibleClient,
        silent: false,
        vibrate: !hasVisibleClient ? [350, 120, 350, 120, 450] : (data.vibrate || [300, 100, 300, 100, 300]),
        timestamp: data.timestamp || Date.now(),
        actions: [
          { action: 'open', title: 'Buka Sekarang' },
          { action: 'dismiss', title: 'Tutup' },
        ],
      };

      const showNotificationPromise = self.registration
        .showNotification(data.title, options)
        .catch(() => {
          // Fallback with minimal options for restrictive mobile browsers (MIUI, ColorOS)
          return self.registration.showNotification(data.title, {
            body: data.body,
            icon: '/tibyan-icon-192.png',
            data: { url: targetUrl },
          });
        });

      // Notify any active clients to refresh their notification count and suppress duplicates
      clientList.forEach((client) => {
        client.postMessage({
          type: 'TIBYAN_PUSH_RECEIVED',
          id: data.id,
          payload: data,
          receivedAt: new Date().toISOString(),
        });
      });

      return showNotificationPromise;
    })
    .catch(() => {
      return self.registration.showNotification(data.title, {
        body: data.body,
        icon: '/tibyan-icon-192.png',
        data: { url: targetUrl },
      });
    });

  event.waitUntil(pushHandlingPromise);
});

// Push subscription renewal when rotated by OS/browser
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.registration.pushManager
      .subscribe(
        event.oldSubscription
          ? event.oldSubscription.options
          : { userVisibleOnly: true }
      )
      .then((newSubscription) => {
        return self.clients
          .matchAll({ type: 'window', includeUncontrolled: true })
          .then((clientList) => {
            clientList.forEach((client) => {
              client.postMessage({
                type: 'TIBYAN_SUBSCRIPTION_CHANGED',
                endpoint: newSubscription.endpoint,
              });
            });
          });
      })
      .catch(() => {})
  );
});

// BroadcastChannel listener for zero-latency background wake-up when browser window is minimized
if (typeof BroadcastChannel !== 'undefined') {
  try {
    const swPushChannel = new BroadcastChannel('tibyan_push_channel_v1');
    swPushChannel.onmessage = (event) => {
      if (event.data && event.data.type === 'TRIGGER_PUSH') {
        const payload = event.data.payload || {};
        const title = payload.title || 'Tibyan Employee Hub';
        const options = payload.options || {};
        if (self.registration && self.registration.showNotification) {
          const pushOptions = {
            body: options.body || '',
            icon: options.icon || '/tibyan-icon-192.png',
            badge: options.badge || '/tibyan-icon-192.png',
            tag: options.tag || `tibyan-${Date.now()}`,
            renotify: options.renotify ?? true,
            requireInteraction: options.requireInteraction ?? false,
            silent: options.silent ?? false,
            data: options.data || { url: '/' },
            vibrate: [200, 100, 200],
          };

          self.registration.showNotification(title, pushOptions).catch(() => {
            return self.registration.showNotification(title, {
              body: options.body || '',
              icon: '/tibyan-icon-192.png',
              data: options.data || { url: '/' },
            });
          });
        }
      }
    };
  } catch {
    // BroadcastChannel unsupported fallback
  }
}

// Message listener from foreground client to trigger local OS notification
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_OS_NOTIFICATION') {
    const payload = event.data.payload || {};
    const title = payload.title || 'Tibyan Employee Hub';
    const options = payload.options || {};
    if (self.registration && self.registration.showNotification) {
      const primaryOptions = {
        body: options.body || '',
        icon: options.icon || '/tibyan-icon-192.png',
        badge: options.badge || '/tibyan-icon-192.png',
        tag: options.tag || `tibyan-${Date.now()}`,
        renotify: options.renotify ?? true,
        requireInteraction: options.requireInteraction ?? false,
        silent: options.silent ?? false,
        data: options.data || { url: '/' },
        vibrate: [200, 100, 200],
      };

      event.waitUntil(
        self.registration.showNotification(title, primaryOptions).catch(() => {
          // Minimal fallback
          return self.registration.showNotification(title, {
            body: options.body || '',
            icon: '/tibyan-icon-192.png',
            data: options.data || { url: '/' },
          });
        })
      );
    }
  }
});

// Push notification click event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  // If user clicked the 'dismiss' action button, do not focus or navigate
  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = event.notification.data?.url || '/';
  const notificationId = event.notification.data?.id;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (clientList.length > 0) {
        const client = clientList[0];
        if ('focus' in client) {
          client.focus();
        }
        client.postMessage({
          type: 'TIBYAN_NOTIFICATION_CLICK',
          url: targetUrl,
          notificationId,
        });
        return;
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
