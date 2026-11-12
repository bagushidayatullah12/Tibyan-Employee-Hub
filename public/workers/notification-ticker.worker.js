// public/workers/notification-ticker.worker.js
// Dedicated background ticker worker for Tibyan Employee Hub
// Runs off the main UI thread to evade Chromium/Edge window occlusion and background throttling

let tickerTimer = null;

self.addEventListener('message', (e) => {
  const data = e.data;
  const isStart = data === 'START' || (data && data.type === 'START');
  const isStop = data === 'STOP' || (data && data.type === 'STOP');

  if (isStart) {
    if (tickerTimer) {
      clearInterval(tickerTimer);
      tickerTimer = null;
    }
    const interval = (data && typeof data === 'object' && data.interval) || 10000;
    tickerTimer = setInterval(() => {
      self.postMessage('TICK');
    }, interval);
  } else if (isStop) {
    if (tickerTimer) {
      clearInterval(tickerTimer);
      tickerTimer = null;
    }
  }
});
