/**
 * Synthesizer bunyi chime lembut via Web Audio API (tanpa file MP3 eksternal).
 * Cooldown 10 detik: selama pengguna tetap membungkuk, chime diulang supaya
 * pengingat tetap terdengar tanpa terasa seperti alarm darurat.
 */

export const AUDIO_ALERT_COOLDOWN_MS = 10_000;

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
 * Memainkan nada chime 3-ketuk lembut (E5 -> G5 -> B5) dengan cooldown 10 detik.
 * Mengembalikan `true` jika chime dijadwalkan untuk diputar.
 */
export function playPostureChime(muted = false): boolean {
  if (muted) return false;

  const now = Date.now();
  if (now - lastChimeTimestamp < AUDIO_ALERT_COOLDOWN_MS) {
    return false;
  }

  const ctx = getAudioContext();
  if (!ctx) return false;

  const scheduleChime = () => {
    const startAt = ctx.currentTime + 0.02;
    const notes = [
      { frequency: 659.25, offset: 0, duration: 0.18, peakGain: 0.22 }, // E5
      { frequency: 783.99, offset: 0.16, duration: 0.18, peakGain: 0.2 }, // G5
      { frequency: 987.77, offset: 0.32, duration: 0.3, peakGain: 0.22 }, // B5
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
    } catch {
      // Abaikan kegagalan penjadwalan oscillator (mis. konteks ditutup)
    }
  };

  try {
    // Cadangkan slot cooldown sebelum resume async agar loop rAF tidak menumpuk chime.
    lastChimeTimestamp = now;

    if (ctx.state === 'suspended') {
      // Browser memblokir audio sampai ada gesture: jadwalkan setelah resume sukses.
      void ctx.resume().then(scheduleChime).catch(() => undefined);
    } else {
      scheduleChime();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Memainkan nada bel lembut (C5 -> E5 -> G5) saat waktu Active Break dimulai
 * atau berpindah ke gerakan peregangan berikutnya.
 */
export function playBreakBellChime(muted = false): boolean {
  if (muted) return false;

  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }

  const startAt = ctx.currentTime + 0.02;
  const notes = [
    { frequency: 523.25, offset: 0, duration: 0.22, peakGain: 0.08 }, // C5
    { frequency: 659.25, offset: 0.14, duration: 0.24, peakGain: 0.08 }, // E5
    { frequency: 783.99, offset: 0.28, duration: 0.38, peakGain: 0.07 }, // G5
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

    return true;
  } catch {
    return false;
  }
}
