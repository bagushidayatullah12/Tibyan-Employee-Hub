// public/sw.js
// Production PWA Service Worker for Tibyan Employee Hub
// Features: App Shell Cache, Push Notification Event Listener, Clean Update Handling, Offline Fallback & Runtime Asset Caching

const CACHE_NAME = 'tibyan-hub-shell-v13';
const DEFAULT_SW_VAPID_PUBLIC_KEY =
  'BDD988HJffiAJ0S_k894ZHg22VNHDDDJxirqaAsWHVGQ5qcoIm3kdf9KzVAQa_2pEcO2WnIJqG0BckOeOveudvc';

function swUrlBase64ToUint8Array(base64String) {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/tibyan-icon-180.png',
  '/tibyan-icon-192.png',
  '/tibyan-icon-512.png',
  '/tibyan-icon.svg',
  '/tibyan-logo-transparent.svg',
  '/tibyan-badge-96.png',
  '/tibyan-badge.svg',
  '/fonts/cairo-arabic-var.woff2',
  '/fonts/cairo-latin-ext-var.woff2',
  '/fonts/cairo-latin-var.woff2',
  '/fonts/plus-jakarta-sans-latin-ext-var.woff2',
  '/fonts/plus-jakarta-sans-latin-var.woff2',
  '/fonts/general-sans-latin-ext-var.woff2',
  '/fonts/general-sans-latin-var.woff2',
  '/sounds/tibyan-notification.wav',
  '/ringtones/tahap-1-cuti.mp3',
  '/ringtones/tahap-2-cuti.mp3',
  '/ringtones/tahap-3-cuti.mp3',
  '/ringtones/tahap-4-cuti.mp3',
  '/ringtones/pengumuman.mp3',
  '/ringtones/notifikasi-umum.mp3',
];

const isLocalhostSw = () =>
  self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

// Install: pre-cache application shell in production (skip localhost dev to keep DevTools clean)
self.addEventListener('install', (event) => {
  self.skipWaiting();
  if (isLocalhostSw()) {
    return;
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {
        // Non-blocking fallback
      });
    })
  );
});

const SW_USER_STATE_CACHE = 'tibyan-sw-state-v1';
const SW_USER_STATE_KEY = '/__tibyan_active_sw_user_v1';
const SW_PUSHED_IDS_KEY = '/__tibyan_sw_pushed_ids_v1';

// Activate: clean up outdated caches (and any stale dev shell caches on localhost)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) =>
            isLocalhostSw()
              ? key.startsWith('tibyan-hub-shell-')
              : key !== CACHE_NAME && key !== SW_USER_STATE_CACHE
          )
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

let activeSwUserContext = null;

function loadSwPushedIds() {
  if (typeof caches === 'undefined') return Promise.resolve([]);
  return caches
    .open(SW_USER_STATE_CACHE)
    .then((cache) => cache.match(SW_PUSHED_IDS_KEY))
    .then((res) => (res ? res.json() : []))
    .then((arr) => (Array.isArray(arr) ? arr.map((v) => String(v || '').trim()).filter(Boolean) : []))
    .catch(() => []);
}

function recordSwPushedId(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId || typeof caches === 'undefined') return Promise.resolve();
  return caches
    .open(SW_USER_STATE_CACHE)
    .then((cache) =>
      loadSwPushedIds().then((existing) => {
        if (existing.includes(cleanId)) return existing;
        const next = [...existing, cleanId].slice(-300);
        return cache
          .put(
            SW_PUSHED_IDS_KEY,
            new Response(JSON.stringify(next), {
              headers: { 'Content-Type': 'application/json' },
            })
          )
          .then(() => next);
      })
    )
    .catch(() => []);
}

function broadcastSwPushedIdsToClients(targetClient) {
  return loadSwPushedIds()
    .then((ids) => {
      if (!ids || ids.length === 0) return;
      if (targetClient && typeof targetClient.postMessage === 'function') {
        targetClient.postMessage({ type: 'TIBYAN_SYNC_PUSHED_IDS', ids });
        return;
      }
      if (!self.clients || typeof self.clients.matchAll !== 'function') return;
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'TIBYAN_SYNC_PUSHED_IDS', ids });
        });
      });
    })
    .catch(() => {});
}

function persistSwUserContext(ctx) {
  if (typeof caches === 'undefined') return Promise.resolve();
  return caches
    .open(SW_USER_STATE_CACHE)
    .then((cache) => {
      if (!ctx) {
        return cache.delete(SW_USER_STATE_KEY);
      }
      return cache.put(
        SW_USER_STATE_KEY,
        new Response(JSON.stringify(ctx), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
    })
    .catch(() => {});
}

function loadSwUserContext() {
  if (activeSwUserContext) {
    return Promise.resolve(activeSwUserContext);
  }
  if (typeof caches === 'undefined') {
    return Promise.resolve(null);
  }
  return caches
    .open(SW_USER_STATE_CACHE)
    .then((cache) => cache.match(SW_USER_STATE_KEY))
    .then((res) => (res ? res.json() : null))
    .then((parsed) => {
      if (parsed && typeof parsed === 'object') {
        activeSwUserContext = parsed;
      }
      return activeSwUserContext;
    })
    .catch(() => activeSwUserContext);
}

function expandSwEmployeeAliases(rawId) {
  if (!rawId || typeof rawId !== 'string') return [];
  const trimmed = rawId.trim().toLowerCase();
  if (!trimmed) return [];
  const out = new Set([trimmed]);
  const empMatch = trimmed.match(/^emp[-_]?(\d+)$/i);
  const uuidMatch = trimmed.match(/^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$/i);
  const seqStr = (empMatch && empMatch[1]) || (uuidMatch && uuidMatch[1]);
  if (seqStr) {
    const seq = parseInt(seqStr, 10);
    if (!Number.isNaN(seq) && seq > 0 && seq <= 9999) {
      const seqPad3 = String(seq).padStart(3, '0');
      const seqPad4 = String(seq).padStart(4, '0');
      const hexPad = seq.toString(16).padStart(12, '0');
      const decPad = String(seq).padStart(12, '0');
      out.add(`emp-${seqPad3}`);
      out.add(`emp-${seq}`);
      out.add(`bbbbbbbb-${seqPad4}-0000-0000-${hexPad}`);
      out.add(`bbbbbbbb-${seqPad4}-0000-0000-${decPad}`);
    }
  }
  return Array.from(out);
}

function shouldDisplayPushForActiveUser(data, userCtx) {
  const ctx = userCtx || activeSwUserContext;
  if (!ctx || !Array.isArray(ctx.aliases) || ctx.aliases.length === 0) {
    return true;
  }

  const recId = String((data && data.recipient_id) || '').trim().toLowerCase();
  const empId = String((data && data.employee_id) || '').trim().toLowerCase();
  const tgtId = String((data && data.target_id) || '').trim().toLowerCase();
  const tgtRole = String((data && data.target_role) || '').trim().toLowerCase();
  const tgtScope = String((data && data.target_scope) || '').trim().toLowerCase();
  const instId = String((data && data.institution_id) || '').trim().toLowerCase();

  // If payload carries no targeting metadata (e.g., synthetic server test push), display cleanly
  if (!recId && !empId && !tgtId && !tgtRole && !tgtScope) {
    return true;
  }

  const aliasSet = new Set(ctx.aliases);
  const roleSet = new Set(ctx.roleCodes || []);
  const activeInstId = String(ctx.institutionId || '').trim().toLowerCase();
  const instOk = !instId || instId === 'null' || !activeInstId || instId === activeInstId;

  const hasAliasMatch = (val) => {
    if (!val) return false;
    return expandSwEmployeeAliases(val).some((a) => aliasSet.has(a));
  };

  if (hasAliasMatch(recId) || hasAliasMatch(empId) || hasAliasMatch(tgtId)) {
    return true;
  }

  const resolvedRole = tgtRole || (recId.startsWith('role:') ? recId.slice(5).trim() : '');
  if (resolvedRole) {
    const isCrossBranchRole =
      resolvedRole === 'super_admin' ||
      resolvedRole === 'pembina_yayasan' ||
      resolvedRole === 'admin_hr';
    return roleSet.has(resolvedRole) && (instOk || isCrossBranchRole);
  }

  if (tgtScope === 'division' || tgtScope === 'unit' || tgtScope === 'position') {
    if (!instOk) return false;
    if (!tgtId || tgtId === 'broadcast-target' || tgtId === 'all') {
      return true;
    }
    if (roleSet.has('super_admin') || roleSet.has('pembina_yayasan') || roleSet.has('admin_hr')) {
      return true;
    }
    const userScopeId =
      tgtScope === 'division'
        ? String(ctx.divisionId || '').trim().toLowerCase()
        : tgtScope === 'unit'
          ? String(ctx.unitId || '').trim().toLowerCase()
          : String(ctx.positionId || '').trim().toLowerCase();
    if (userScopeId) {
      return userScopeId === tgtId;
    }
    return true;
  }

  const isBroadcast =
    recId === 'broadcast-target' ||
    recId === 'all' ||
    tgtScope === 'broadcast' ||
    tgtScope === 'yayasan' ||
    tgtScope === 'all' ||
    (tgtScope === 'institution' &&
      (!recId || recId === 'broadcast-target' || recId === 'all'));

  if (isBroadcast) {
    return instOk;
  }

  // Personal notification addressed to another user — drop silently before showing banner
  return false;
}

// Message handler for user-initiated update prompt and active-user push scoping
self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data.type === 'TIBYAN_SYNC_ACTIVE_USER' && event.data.payload) {
    const p = event.data.payload;
    const aliases = new Set();
    if (p.profileId) {
      expandSwEmployeeAliases(String(p.profileId)).forEach((a) => aliases.add(a));
    }
    if (Array.isArray(p.aliases)) {
      p.aliases.forEach((raw) => {
        expandSwEmployeeAliases(String(raw)).forEach((a) => aliases.add(a));
      });
    }
    const nextCtx = {
      profileId: p.profileId ? String(p.profileId).trim().toLowerCase() : null,
      aliases: Array.from(aliases),
      roleCodes: Array.isArray(p.roleCodes)
        ? p.roleCodes.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
        : [],
      institutionId: p.institutionId ? String(p.institutionId).trim().toLowerCase() : null,
      divisionId: p.divisionId ? String(p.divisionId).trim().toLowerCase() : null,
      unitId: p.unitId ? String(p.unitId).trim().toLowerCase() : null,
      positionId: p.positionId ? String(p.positionId).trim().toLowerCase() : null,
      vapidPublicKey:
        typeof p.vapidPublicKey === 'string' && p.vapidPublicKey.trim()
          ? p.vapidPublicKey.trim()
          : DEFAULT_SW_VAPID_PUBLIC_KEY,
    };
    const syncOp = loadSwUserContext()
      .then((prevCtx) => {
        const pendingEndpoint = prevCtx && prevCtx.rotatedEndpoint ? prevCtx.rotatedEndpoint : null;
        activeSwUserContext = nextCtx;
        if (pendingEndpoint && self.clients && typeof self.clients.matchAll === 'function') {
          return persistSwUserContext(activeSwUserContext).then(() =>
            self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
              clients.forEach((client) => {
                client.postMessage({
                  type: 'TIBYAN_SUBSCRIPTION_CHANGED',
                  endpoint: pendingEndpoint,
                });
              });
            })
          );
        }
        return persistSwUserContext(activeSwUserContext);
      })
      .catch(() => persistSwUserContext(nextCtx));
    const broadcastIdsOp = broadcastSwPushedIdsToClients(event.source);
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(Promise.all([syncOp, broadcastIdsOp]));
    }
    return;
  }
  if (event.data.type === 'TIBYAN_REQUEST_PUSHED_IDS') {
    const syncIdsOp = broadcastSwPushedIdsToClients(event.source);
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(syncIdsOp);
    }
    return;
  }
  if (event.data.type === 'TIBYAN_CLEAR_ACTIVE_USER') {
    activeSwUserContext = null;
    const clearOp = persistSwUserContext(null);
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(clearOp);
    }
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

  const isCodeOrImmutableAssetPath = (pathname) =>
    pathname.startsWith('/assets/') ||
    /\.(?:js|mjs|cjs|css|wasm)$/i.test(pathname);

  const isHtmlContentType = (res) => {
    if (!res || !res.headers) return false;
    return String(res.headers.get('content-type') || '')
      .toLowerCase()
      .includes('text/html');
  };

  // 1. Navigation requests (HTML pages / SPA route refresh & deep links)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then((networkResponse) => {
          // Only update cached app shell when server returns a genuine 200 HTML document
          if (networkResponse && networkResponse.status === 200 && isHtmlContentType(networkResponse)) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/index.html', responseClone);
            });
            return networkResponse;
          }
          // If server returns 404, 500, or non-HTML status, fallback to cached index.html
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
  const expectsNonHtmlCodeAsset = isCodeOrImmutableAssetPath(url.pathname);
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (!networkResponse) return networkResponse;

        // Guard against SPA rewrite HTML poisoning for stale JS/CSS/Wasm module chunks
        if (expectsNonHtmlCodeAsset && isHtmlContentType(networkResponse)) {
          caches.open(CACHE_NAME).then((cache) => cache.delete(event.request)).catch(() => {});
          return new Response('/* Module asset not found (stale deployment chunk) */', {
            status: 404,
            statusText: 'Not Found',
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          });
        }

        if (networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse && !(expectsNonHtmlCodeAsset && isHtmlContentType(cachedResponse))) {
            return cachedResponse;
          }
          return new Response('Offline', { status: 503, statusText: 'Offline Service' });
        });
      })
  );
});

function scheduleSwMobileShadeRetract(tag, notifTitle, opts) {
  const isAndroidSwRuntime =
    typeof self !== 'undefined' &&
    self.navigator &&
    /Android/i.test(self.navigator.userAgent || '');

  if (!isAndroidSwRuntime || !self.registration || !self.registration.getNotifications || !tag) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(() => {
      self.registration
        .getNotifications({ tag })
        .then((list) => {
          if (!list || list.length === 0) return;
          list.forEach((n) => {
            try {
              n.close();
            } catch {
              // ignore close errors
            }
          });
          return self.registration.showNotification(notifTitle, {
            body: opts.body || '',
            icon: opts.icon || '/tibyan-icon-192.png',
            badge: opts.badge || '/tibyan-badge-96.png',
            tag,
            renotify: false,
            requireInteraction: false,
            silent: true,
            timestamp: opts.timestamp || Date.now(),
            data: opts.data || { url: '/' },
          });
        })
        .catch(() => {})
        .finally(resolve);
    }, 2600);
  });
}

function resolveSwNotificationSoundVariant(meta) {
  if (!meta || typeof meta !== 'object') return 'general';
  const explicit = String(meta.soundVariant || meta.sound_variant || '').trim().toLowerCase();
  if (
    explicit === 'leave_stage_1' ||
    explicit === 'leave_stage_2' ||
    explicit === 'leave_stage_3' ||
    explicit === 'leave_stage_4' ||
    explicit === 'announcement' ||
    explicit === 'general'
  ) {
    return explicit;
  }

  const eventType = String(meta.event_type || '').trim().toLowerCase();
  const dedupKey = String(meta.deduplication_key || '').trim().toLowerCase();
  const title = String(meta.title || '').trim().toLowerCase();
  const body = String(meta.body || '').trim().toLowerCase();
  const combinedText = `${title} ${body}`;

  const isNonApprovalLeaveText =
    /\b(ditolak|tidak disetujui|antrean|menunggu persetujuan|permohonan cuti terkirim|pengajuan cuti baru)\b/i.test(
      combinedText
    );

  if (eventType !== 'leave.submitted' && eventType !== 'leave.rejected' && !isNonApprovalLeaveText) {
    const isLeaveApproval =
      eventType === 'leave.approved' ||
      dedupKey.startsWith('leave.approved:') ||
      (combinedText.includes('cuti') && combinedText.includes('disetujui'));
    if (isLeaveApproval) {
      const stepMatch = dedupKey.match(/:step-([1-4])(?::|$)/);
      const titleMatch = title.match(/\b(?:tahap|step)(?:\s+ke)?\s*[-:#]?\s*([1-4])\b/i);
      const bodyMatch = body.match(/\b(?:tahap|step)(?:\s+ke)?\s*[-:#]?\s*([1-4])\b/i);
      const stage = (stepMatch && stepMatch[1]) || (titleMatch && titleMatch[1]) || (bodyMatch && bodyMatch[1]);
      if (stage === '1') return 'leave_stage_1';
      if (stage === '2') return 'leave_stage_2';
      if (stage === '3') return 'leave_stage_3';
      if (stage === '4') return 'leave_stage_4';
    }
  }

  if (
    eventType === 'announcement.published' ||
    eventType.startsWith('announcement.') ||
    dedupKey.startsWith('announcement.') ||
    title.startsWith('pengumuman') ||
    /\bpengumuman\s+baru\b/i.test(title)
  ) {
    return 'announcement';
  }

  return 'general';
}

function broadcastNotificationSoundToClients(meta) {
  if (!self.clients || typeof self.clients.matchAll !== 'function') {
    return Promise.resolve();
  }
  const soundVariant = resolveSwNotificationSoundVariant(meta);
  return self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clientList) => {
      clientList.forEach((client) => {
        client.postMessage({
          type: 'TIBYAN_PLAY_NOTIFICATION_SOUND',
          id: meta && meta.id ? meta.id : undefined,
          event_type: meta && meta.event_type ? meta.event_type : undefined,
          priority: meta && meta.priority ? meta.priority : undefined,
          title: meta && meta.title ? meta.title : undefined,
          body: meta && meta.body ? meta.body : undefined,
          deduplication_key: meta && meta.deduplication_key ? meta.deduplication_key : undefined,
          soundVariant,
        });
      });
    })
    .catch(() => {});
}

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

  const sanitizeSwTargetUrl = (raw) => {
    try {
      const parsed = new URL(typeof raw === 'string' && raw.trim() ? raw.trim() : '/', self.location.origin);
      if (parsed.origin === self.location.origin && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
      }
    } catch {
      // Fallback to root
    }
    return '/';
  };

  const notificationTag = data.tag || (data.id ? `tibyan-${data.id}` : `tibyan-${Date.now()}`);
  const targetUrl = sanitizeSwTargetUrl(data.url || data.action_url || (data.data && data.data.url) || '/');

  const pushHandlingPromise = loadSwUserContext()
    .then((userCtx) => {
      if (!shouldDisplayPushForActiveUser(data, userCtx)) {
        return null;
      }
      return self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clientList) => {
          const hasVisibleClient = clientList.some(
            (c) => c.visibilityState === 'visible' || c.focused
          );

          // Keep requireInteraction: false everywhere so Desktop (Action Center) and Mobile
          // auto-collapse the pop-up banner back into the notification shade after a few seconds.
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
            requireInteraction: false,
            silent: false,
            vibrate: !hasVisibleClient ? [350, 120, 350, 120, 450] : (data.vibrate || [300, 100, 300, 100, 300]),
            timestamp: data.timestamp || Date.now(),
          };

          const recordPushedPromise =
            data && data.id ? recordSwPushedId(String(data.id)) : Promise.resolve();

          const showNotificationPromise = self.registration
            .showNotification(data.title, options)
            .then(() =>
              Promise.all([
                recordPushedPromise,
                hasVisibleClient
                  ? scheduleSwMobileShadeRetract(notificationTag, data.title, options)
                  : Promise.resolve(),
              ])
            )
            .catch(() => {
              // Fallback with minimal options for restrictive mobile browsers (MIUI, ColorOS)
              return self.registration
                .showNotification(data.title, {
                  body: data.body,
                  icon: '/tibyan-icon-192.png',
                  tag: notificationTag,
                  requireInteraction: false,
                  data: { url: targetUrl },
                })
                .then(() =>
                  Promise.all([
                    recordPushedPromise,
                    hasVisibleClient
                      ? scheduleSwMobileShadeRetract(notificationTag, data.title, options)
                      : Promise.resolve(),
                  ])
                );
            });

          // Notify any active clients to refresh their notification count, play signature ringtone, and suppress duplicates
          clientList.forEach((client) => {
            client.postMessage({
              type: 'TIBYAN_PUSH_RECEIVED',
              id: data.id,
              payload: data,
              playSound: true,
              soundVariant: resolveSwNotificationSoundVariant(data),
              receivedAt: new Date().toISOString(),
            });
          });

          return showNotificationPromise;
        });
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

// Push subscription renewal when rotated by OS/browser (including while all tabs/PWA windows are closed)
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    loadSwUserContext()
      .then((userCtx) => {
        const subscribeOpts =
          event.oldSubscription && event.oldSubscription.options
            ? event.oldSubscription.options
            : {
                userVisibleOnly: true,
                applicationServerKey: swUrlBase64ToUint8Array(
                  (userCtx && userCtx.vapidPublicKey) || DEFAULT_SW_VAPID_PUBLIC_KEY
                ),
              };
        return self.registration.pushManager.subscribe(subscribeOpts).then((newSubscription) => {
          return self.clients
            .matchAll({ type: 'window', includeUncontrolled: true })
            .then((clientList) => {
              if (clientList.length > 0) {
                clientList.forEach((client) => {
                  client.postMessage({
                    type: 'TIBYAN_SUBSCRIPTION_CHANGED',
                    endpoint: newSubscription.endpoint,
                  });
                });
                return;
              }
              const nextState = {
                ...(userCtx || {}),
                rotatedEndpoint: newSubscription.endpoint,
                rotatedAt: Date.now(),
              };
              activeSwUserContext = nextState;
              return persistSwUserContext(nextState);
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
            badge: options.badge || '/tibyan-badge-96.png',
            tag: options.tag || `tibyan-${Date.now()}`,
            renotify: options.renotify ?? true,
            requireInteraction: false,
            silent: options.silent ?? false,
            data: options.data || { url: '/' },
            vibrate: [200, 100, 200],
          };

          self.registration
            .showNotification(title, pushOptions)
            .then(() => scheduleSwMobileShadeRetract(pushOptions.tag, title, pushOptions))
            .catch(() => {
              return self.registration.showNotification(title, {
                body: options.body || '',
                icon: '/tibyan-icon-192.png',
                tag: pushOptions.tag,
                requireInteraction: false,
                data: options.data || { url: '/' },
              });
            });

          broadcastNotificationSoundToClients({
            id: payload.notificationId || (options.data && options.data.id) || pushOptions.tag,
            event_type: options.data && options.data.event_type,
            priority: options.data && options.data.priority,
            title: title || (options.data && options.data.title),
            body: options.body || (options.data && options.data.body),
            deduplication_key: options.data && options.data.deduplication_key,
            soundVariant: options.data && options.data.soundVariant,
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
        requireInteraction: false,
        silent: options.silent ?? false,
        data: options.data || { url: '/' },
        vibrate: [200, 100, 200],
      };

      event.waitUntil(
        Promise.all([
          self.registration
            .showNotification(title, primaryOptions)
            .then(() => scheduleSwMobileShadeRetract(primaryOptions.tag, title, primaryOptions))
            .catch(() => {
              // Minimal fallback
              return self.registration.showNotification(title, {
                body: options.body || '',
                icon: '/tibyan-icon-192.png',
                tag: primaryOptions.tag,
                requireInteraction: false,
                data: options.data || { url: '/' },
              });
            }),
          broadcastNotificationSoundToClients({
            id: payload.notificationId || (options.data && options.data.id) || primaryOptions.tag,
            event_type: options.data && options.data.event_type,
            priority: options.data && options.data.priority,
            title: title || (options.data && options.data.title),
            body: options.body || (options.data && options.data.body),
            deduplication_key: options.data && options.data.deduplication_key,
            soundVariant: options.data && options.data.soundVariant,
          }),
        ])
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

  let targetUrl = '/';
  try {
    const rawTarget = event.notification.data?.url || '/';
    const parsedTarget = new URL(String(rawTarget), self.location.origin);
    if (
      parsedTarget.origin === self.location.origin &&
      (parsedTarget.protocol === 'https:' || parsedTarget.protocol === 'http:')
    ) {
      targetUrl = `${parsedTarget.pathname}${parsedTarget.search}${parsedTarget.hash}` || '/';
    }
  } catch {
    targetUrl = '/';
  }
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
