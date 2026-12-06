/**
 * Utilitas Browser Notifications API (OS Desktop Notification Banner)
 * untuk memberi pengingat yang muncul di Windows/macOS saat pengguna
 * sedang membuka tab browser lain atau aplikasi lain.
 */

export type DesktopNotificationPermission = NotificationPermission | 'unsupported';

const SLOUCH_NOTIFICATION_COOLDOWN_MS = 15_000;
let lastSlouchNotificationAt = 0;

let activeBreakNotification: Notification | null = null;
let activePostureNotification: Notification | null = null;
let cachedIconDataUrl: string | null = null;

const permissionListeners = new Set<(permission: DesktopNotificationPermission) => void>();

export function getDesktopNotificationPermission(): DesktopNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function emitPermissionChange(): void {
  const current = getDesktopNotificationPermission();
  for (const listener of permissionListeners) {
    listener(current);
  }
}

export function subscribeNotificationPermission(
  listener: (permission: DesktopNotificationPermission) => void,
): () => void {
  permissionListeners.add(listener);
  return () => {
    permissionListeners.delete(listener);
  };
}

export async function requestDesktopNotificationPermission(): Promise<DesktopNotificationPermission> {
  const current = getDesktopNotificationPermission();
  if (current !== 'default') {
    emitPermissionChange();
    return current;
  }

  try {
    const result = await Notification.requestPermission();
    emitPermissionChange();
    return result;
  } catch {
    const fallback = getDesktopNotificationPermission();
    emitPermissionChange();
    return fallback;
  }
}

/**
 * Menghasilkan ikon PNG 128x128 logo ErgoPulse sekali jalan agar Windows Action Center
 * merender banner notifikasi dengan ikon aplikasi (Windows tidak mendukung SVG data URI).
 */
function getNotificationIconDataUrl(): string | undefined {
  if (cachedIconDataUrl) return cachedIconDataUrl;
  if (typeof document === 'undefined') return undefined;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    // Latar Sage Teal membulat
    ctx.fillStyle = '#558B7B';
    ctx.beginPath();
    ctx.roundRect(0, 0, 128, 128, 28);
    ctx.fill();

    // Gelombang pulsa putih
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(22, 68);
    ctx.lineTo(42, 68);
    ctx.lineTo(54, 42);
    ctx.lineTo(72, 90);
    ctx.lineTo(84, 62);
    ctx.lineTo(106, 68);
    ctx.stroke();

    // Titik aksen Warm Amber/Gold
    ctx.fillStyle = '#F7C948';
    ctx.beginPath();
    ctx.arc(100, 32, 10, 0, Math.PI * 2);
    ctx.fill();

    cachedIconDataUrl = canvas.toDataURL('image/png');
    return cachedIconDataUrl;
  } catch {
    return undefined;
  }
}

function closeSafe(notification: Notification | null): void {
  if (!notification) return;
  try {
    notification.close();
  } catch {
    // Abaikan jika browser sudah menutup notifikasi
  }
}

interface SpawnNotificationOptions {
  title: string;
  body: string;
  tagPrefix: string;
  requireInteraction?: boolean;
  previous?: Notification | null;
}

function spawnDesktopNotification({
  title,
  body,
  tagPrefix,
  requireInteraction = false,
  previous = null,
}: SpawnNotificationOptions): Notification | null {
  if (getDesktopNotificationPermission() !== 'granted') return null;

  closeSafe(previous);

  try {
    const options: NotificationOptions = {
      body,
      // Tag unik per kejadian agar Windows selalu memunculkan banner popup baru
      // dan tidak menimpanya diam-diam di Notification Center.
      tag: `${tagPrefix}-${Date.now()}`,
      requireInteraction,
    };

    const icon = getNotificationIconDataUrl();
    if (icon) {
      options.icon = icon;
      options.badge = icon;
    }

    const notification = new Notification(title, options);
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Abaikan jika browser membatasi focus
      }
      notification.close();
    };
    return notification;
  } catch {
    return null;
  }
}

export function dismissFocusBreakNotification(): void {
  closeSafe(activeBreakNotification);
  activeBreakNotification = null;
}

export function notifyPostureSlouch(force = false): boolean {
  if (typeof document === 'undefined') return false;
  if (!force && !document.hidden && document.hasFocus()) return false;

  const now = Date.now();
  if (!force && now - lastSlouchNotificationAt < SLOUCH_NOTIFICATION_COOLDOWN_MS) {
    return false;
  }

  lastSlouchNotificationAt = now;
  const created = spawnDesktopNotification({
    title: 'ErgoPulse — Tegakkan Postur Anda',
    body: 'Anda terdeteksi membungkuk selama ≥5 detik. Klik banner ini untuk kembali ke Workspace.',
    tagPrefix: 'ergopulse-posture-slouch',
    requireInteraction: false,
    previous: activePostureNotification,
  });

  if (created) {
    activePostureNotification = created;
    return true;
  }
  return false;
}

export function notifyFocusBreakReady(): boolean {
  const created = spawnDesktopNotification({
    title: 'ErgoPulse — Waktunya Active Break!',
    body: 'Sesi fokus telah selesai. Jauhkan mata dari layar & klik banner ini untuk peregangan.',
    tagPrefix: 'ergopulse-active-break',
    requireInteraction: true,
    previous: activeBreakNotification,
  });

  if (created) {
    activeBreakNotification = created;
    return true;
  }
  return false;
}

export function sendTestDesktopNotification(): boolean {
  const created = spawnDesktopNotification({
    title: 'ErgoPulse — Banner Notifikasi Aktif',
    body: 'Notifikasi desktop siap muncul saat waktu Active Break tiba atau postur membungkuk.',
    tagPrefix: 'ergopulse-test-banner',
    requireInteraction: false,
  });
  return Boolean(created);
}
