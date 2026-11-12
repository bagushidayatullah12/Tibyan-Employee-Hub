// public/workers/realtime-heartbeat.worker.js
// Dedicated heartbeat worker for @supabase/realtime-js
// Matches RealtimeClient worker protocol to keep WebSocket connections alive when tab is minimized

let heartbeatTimer = null;

self.addEventListener('message', (e) => {
  if (e.data && e.data.event === 'start') {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    const interval = Number(e.data.interval) || 15000;
    heartbeatTimer = setInterval(() => {
      self.postMessage({ event: 'keepAlive' });
    }, interval);
  } else if (e.data && e.data.event === 'stop') {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }
});
