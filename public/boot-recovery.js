(function () {
  var RECOVERY_KEY = 'tibyan_chunk_recovery_ts';
  var COOLDOWN_MS = 30000;
  var recovering = false;
  function recoverStaleDeployment() {
    if (recovering) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      var now = Date.now();
      var prev = Number(sessionStorage.getItem(RECOVERY_KEY) || '0');
      if (prev && now - prev < COOLDOWN_MS) return;
      sessionStorage.setItem(RECOVERY_KEY, String(now));
    } catch (e) {
      return;
    }
    recovering = true;
    var tasks = [];
    if (typeof caches !== 'undefined' && caches.keys) {
      tasks.push(
        caches.keys().then(function (keys) {
          return Promise.all(
            keys
              .filter(function (k) { return k.indexOf('tibyan-hub-shell-') === 0; })
              .map(function (k) { return caches.delete(k); })
          );
        }).catch(function () {})
      );
    }
    if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      tasks.push(
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
        }).catch(function () {})
      );
    }
    Promise.all(tasks).finally(function () {
      window.location.reload();
    });
  }
  window.addEventListener(
    'error',
    function (evt) {
      if (window.__TIBYAN_APP_MOUNTED__) return;
      var target = evt && evt.target;
      if (!target || target === window) return;
      var tag = target.tagName;
      var src = tag === 'SCRIPT' ? target.src : tag === 'LINK' ? target.href : '';
      if (
        (tag === 'SCRIPT' && target.type === 'module' && src && src.indexOf('/assets/') !== -1) ||
        (tag === 'LINK' && target.rel === 'modulepreload' && src && src.indexOf('/assets/') !== -1)
      ) {
        recoverStaleDeployment();
      }
    },
    true
  );
})();
