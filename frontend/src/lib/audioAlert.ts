/**
 * Synthesizer bunyi chime lembut via Web Audio API (tanpa file MP3 eksternal).
 * Menyimpan satu instance AudioContext global agar tetap bisa berbunyi dari background tab
 * setelah di-unlock lewat interaksi pengguna (klik Mulai Kamera, Kalibrasi, atau Start Timer).
 */

export const AUDIO_ALERT_COOLDOWN_MS = 10_000;

let sharedAudioCtx: AudioContext | null = null;
let isAudioPrimed = false;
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

function primeSilentBuffer(ctx: AudioContext): void {
  if (isAudioPrimed) return;
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    isAudioPrimed = true;
  } catch {
    // Abaikan jika browser belum mengizinkan priming
  }
}

/**
 * Membuka & me-resume AudioContext global tepat saat interaksi pengguna
 * (klik tombol Mulai Kamera, Kalibrasi, atau Start Timer) agar alarm audio
 * tidak diblokir autoplay policy saat dipicu dari background tab.
 */
export async function unlockAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Abaikan bila browser memblokir resume sebelum gesture berikutnya
    }
  }

  if (ctx.state === 'running') {
    primeSilentBuffer(ctx);
  }
}

/** Alias kompatibilitas untuk komponen lain yang mengimpor unlockAudioContext. */
export const unlockAudioContext = unlockAudio;

export function resetAudioCooldown(): void {
  lastChimeTimestamp = 0;
}

interface ChimeNote {
  frequency: number;
  offset: number;
  duration: number;
  peakGain: number;
}

function scheduleNotes(ctx: AudioContext, notes: readonly ChimeNote[]): void {
  const startAt = ctx.currentTime + 0.02;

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
}

function playWithAutoResume(notes: readonly ChimeNote[]): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          primeSilentBuffer(ctx);
          scheduleNotes(ctx, notes);
        })
        .catch(() => undefined);
    } else {
      scheduleNotes(ctx, notes);
    }
    return true;
  } catch {
    return false;
  }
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

  // Cadangkan slot cooldown sebelum resume async agar loop tidak menumpuk chime.
  lastChimeTimestamp = now;

  return playWithAutoResume([
    { frequency: 659.25, offset: 0, duration: 0.18, peakGain: 0.22 }, // E5
    { frequency: 783.99, offset: 0.16, duration: 0.18, peakGain: 0.2 }, // G5
    { frequency: 987.77, offset: 0.32, duration: 0.3, peakGain: 0.22 }, // B5
  ]);
}

/**
 * Memainkan nada bel lembut (C5 -> E5 -> G5) saat waktu Active Break dimulai
 * atau berpindah ke gerakan peregangan berikutnya.
 */
export function playBreakBellChime(muted = false): boolean {
  if (muted) return false;

  return playWithAutoResume([
    { frequency: 523.25, offset: 0, duration: 0.22, peakGain: 0.2 }, // C5
    { frequency: 659.25, offset: 0.14, duration: 0.24, peakGain: 0.2 }, // E5
    { frequency: 783.99, offset: 0.28, duration: 0.38, peakGain: 0.18 }, // G5
  ]);
}
