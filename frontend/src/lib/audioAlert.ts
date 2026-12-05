/**
 * Synthesizer bunyi chime lembut via Web Audio API (tanpa file MP3 eksternal).
 * Menerapkan cooldown 30 detik agar pengingat terasa tenang & tidak mengganggu.
 */

export const AUDIO_ALERT_COOLDOWN_MS = 30_000;

let sharedAudioCtx: AudioContext | null = null;
let lastChimeTimestamp = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;

  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }

  return sharedAudioCtx;
}

/**
 * Membuka AudioContext pada interaksi pengguna (klik tombol kamera/kalibrasi)
 * agar browser tidak memblokir autoplay audio saat peringatan postur muncul.
 */
export async function unlockAudioContext(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Abaikan bila browser memblokir resume sebelum gesture berikutnya
    }
  }
}

export function resetAudioCooldown(): void {
  lastChimeTimestamp = 0;
}

/**
 * Memainkan nada chime 2-ketuk lembut (E5 -> G5) dengan cooldown 30 detik.
 * Mengembalikan `true` jika chime benar-benar diputar.
 */
export function playPostureChime(muted = false): boolean {
  if (muted) return false;

  const now = Date.now();
  if (now - lastChimeTimestamp < AUDIO_ALERT_COOLDOWN_MS) {
    return false;
  }

  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }

  const startAt = ctx.currentTime + 0.02;
  const notes = [
    { frequency: 659.25, offset: 0, duration: 0.24, peakGain: 0.08 }, // E5
    { frequency: 783.99, offset: 0.14, duration: 0.34, peakGain: 0.07 }, // G5
  ];

  try {
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.frequency, startAt + note.offset);

      gain.gain.setValueAtTime(0.0001, startAt + note.offset);
      gain.gain.exponentialRampToValueAtTime(note.peakGain, startAt + note.offset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.offset + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startAt + note.offset);
      osc.stop(startAt + note.offset + note.duration + 0.02);
    }

    lastChimeTimestamp = now;
    return true;
  } catch {
    return false;
  }
}
