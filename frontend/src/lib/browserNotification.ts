/**
 * Utilitas Browser Notifications API ringan untuk memberi pengingat desktop
 * saat pengguna sedang membuka tab browser lain (background tab).
 */

const SLOUCH_NOTIFICATION_COOLDOWN_MS = 15_000;
let lastSlouchNotificationAt = 0;

export function requestDesktopNotificationPermission(): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'default') {
    void Notification.requestPermission().catch(() => undefined);
  }
}

function showDesktopNotification(title: string, body: string, tag: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const notification = new Notification(title, {
      body,
      tag,
      silent: true,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Abaikan jika browser membatasi Notification constructor di konteks tertentu
  }
}

export function notifyPostureSlouch(): void {
  if (typeof document === 'undefined') return;
  if (!document.hidden && document.hasFocus()) return;

  const now = Date.now();
  if (now - lastSlouchNotificationAt < SLOUCH_NOTIFICATION_COOLDOWN_MS) return;

  lastSlouchNotificationAt = now;
  showDesktopNotification(
    'ErgoPulse — Tegakkan Postur Anda',
    'Anda terdeteksi membungkuk selama 5 detik. Klik untuk kembali ke Workspace.',
    'ergopulse-posture-slouch',
  );
}

export function notifyFocusBreakReady(): void {
  if (typeof document === 'undefined') return;
  if (!document.hidden && document.hasFocus()) return;

  showDesktopNotification(
    'ErgoPulse — Waktunya Active Break!',
    'Sesi fokus telah selesai. Klik untuk memulai peregangan 3 gerakan.',
    'ergopulse-active-break',
  );
}
