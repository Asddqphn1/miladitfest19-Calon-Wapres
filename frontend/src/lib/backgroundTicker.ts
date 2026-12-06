/**
 * Menjalankan interval di dalam Web Worker (Blob URL) agar tidak terkena
 * background tab throttling oleh Chrome/Edge/Firefox saat pengguna berpindah tab.
 * Otomatis fallback ke window.setInterval bila Worker/Blob tidak tersedia.
 */
export function createBackgroundTicker(callback: () => void, intervalMs: number): () => void {
  const safeInterval = Math.max(50, Math.round(intervalMs));

  if (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    let worker: Worker | null = null;
    let objectUrl: string | null = null;

    try {
      const workerCode = `
        let timerId = null;
        self.onmessage = function(event) {
          const data = event.data;
          if (!data) return;
          if (data.type === 'start') {
            if (timerId !== null) clearInterval(timerId);
            timerId = setInterval(function() { self.postMessage('tick'); }, data.interval);
          } else if (data.type === 'stop') {
            if (timerId !== null) {
              clearInterval(timerId);
              timerId = null;
            }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      objectUrl = URL.createObjectURL(blob);
      worker = new Worker(objectUrl);
      worker.onmessage = () => {
        callback();
      };
      worker.postMessage({ type: 'start', interval: safeInterval });

      return () => {
        try {
          worker?.postMessage({ type: 'stop' });
          worker?.terminate();
        } catch {
          // Abaikan kegagalan terminasi worker saat halaman ditutup
        }
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }
      };
    } catch {
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // Abaikan
        }
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }

  const fallbackId = window.setInterval(callback, safeInterval);
  return () => {
    window.clearInterval(fallbackId);
  };
}
