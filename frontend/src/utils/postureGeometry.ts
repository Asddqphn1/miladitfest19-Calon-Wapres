import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { PostureCalibration, PostureStatus } from '@/types';

/** Indeks landmark MediaPipe Pose untuk pemantauan postur duduk bagian atas. */
export const POSE_LANDMARK_INDEX = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
} as const;

export const MIN_LANDMARK_CONFIDENCE = 0.5;
export const SLOUCH_ABSOLUTE_ANGLE_THRESHOLD_DEG = 70;
export const SLOUCH_CALIBRATION_DEVIATION_DEG = 20;
export const CALIBRATION_DURATION_MS = 5000;
export const SLOUCH_DEBOUNCE_MS = 5000;
export const LOW_LIGHT_DEBOUNCE_MS = 3000;
/** Acuan neckRatio postur tegak sebelum pengguna melakukan kalibrasi. */
export const DEFAULT_BASE_NECK_RATIO = 0.45;

export interface PostureMetricsFrame {
  hasReliablePose: boolean;
  avgConfidence: number;
  angleDeg: number;
  /** (midShoulder.y - midEar.y) / shoulderWidth; TURUN saat kepala menunduk/membungkuk ke depan. */
  neckRatio: number;
  /** Jarak Euclidean bahu kiri-kanan (koordinat ternormalisasi 0-1); melebar saat dada mendekati kamera. */
  shoulderWidth: number;
  /** Deviasi kemiringan kiri-kanan dari 90° (sudut 2D X-Y garis bahu vs garis kepala). */
  lateralDeviation: number;
}

function getVisibility(landmark: NormalizedLandmark | undefined): number {
  if (!landmark) return 0;
  return typeof landmark.visibility === 'number' ? landmark.visibility : 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Mengevaluasi postur duduk dari landmark telinga, hidung, dan bahu.
 * Membungkuk lurus ke depan (forward slouch) menyusutkan proyeksi vertikal
 * telinga-ke-bahu (neckRatio turun) dan melebarkan bahu di frame
 * (shoulderWidth naik); keduanya menurunkan estimasi sudut efektif di bawah 70°.
 * Kemiringan kiri/kanan tetap dideteksi lewat lateralDeviation dari 90°,
 * karena sudut 2D bahu-kepala tidak berubah saat membungkuk ke depan.
 */
export function evaluatePostureFrame(
  landmarks: NormalizedLandmark[] | undefined,
  calibration: PostureCalibration | null,
): PostureMetricsFrame {
  if (!landmarks || landmarks.length <= POSE_LANDMARK_INDEX.RIGHT_SHOULDER) {
    return {
      hasReliablePose: false,
      avgConfidence: 0,
      angleDeg: 0,
      neckRatio: 0,
      shoulderWidth: 0,
      lateralDeviation: 0,
    };
  }

  const nose = landmarks[POSE_LANDMARK_INDEX.NOSE];
  const leftEar = landmarks[POSE_LANDMARK_INDEX.LEFT_EAR];
  const rightEar = landmarks[POSE_LANDMARK_INDEX.RIGHT_EAR];
  const leftShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
  const rightShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];

  const shoulderVis = (getVisibility(leftShoulder) + getVisibility(rightShoulder)) / 2;
  const earVis = (getVisibility(leftEar) + getVisibility(rightEar)) / 2;
  const noseVis = getVisibility(nose);
  const avgConfidence = Number(((shoulderVis + earVis + noseVis) / 3).toFixed(2));

  if (
    getVisibility(leftShoulder) < MIN_LANDMARK_CONFIDENCE ||
    getVisibility(rightShoulder) < MIN_LANDMARK_CONFIDENCE ||
    (earVis < MIN_LANDMARK_CONFIDENCE && noseVis < MIN_LANDMARK_CONFIDENCE)
  ) {
    return {
      hasReliablePose: false,
      avgConfidence,
      angleDeg: 0,
      neckRatio: 0,
      shoulderWidth: 0,
      lateralDeviation: 0,
    };
  }

  const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
  const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;
  const shoulderWidth = Math.max(
    Math.hypot(leftShoulder.x - rightShoulder.x, leftShoulder.y - rightShoulder.y),
    0.08,
  );

  // Gunakan rata-rata telinga jika terlihat baik; fallback ke hidung bila telinga tertutup.
  const headX =
    earVis >= MIN_LANDMARK_CONFIDENCE ? (leftEar.x + rightEar.x) / 2 : nose.x;
  const headY =
    earVis >= MIN_LANDMARK_CONFIDENCE ? (leftEar.y + rightEar.y) / 2 : nose.y;

  // Metrik 1: rasio leher — jarak vertikal kepala di atas garis bahu, dinormalisasi
  // lebar bahu. Nilai TURUN saat membungkuk lurus ke depan kamera karena proyeksi
  // Y telinga-bahu menyusut, sementara sudut 2D bahu-kepala tetap ~90°.
  const neckRatio = (shoulderMidY - headY) / shoulderWidth;

  // Metrik 2: deviasi lateral — penyimpangan sudut antara garis bahu dan garis
  // kepala terhadap 90° (rumus lama untuk deteksi miring kiri/kanan).
  const shoulderDx = rightShoulder.x - leftShoulder.x;
  const shoulderDy = rightShoulder.y - leftShoulder.y;
  const neckDx = headX - shoulderMidX;
  const neckDy = headY - shoulderMidY;
  const dotProduct = shoulderDx * neckDx + shoulderDy * neckDy;
  const magnitudeProduct = Math.max(
    Math.hypot(shoulderDx, shoulderDy) * Math.hypot(neckDx, neckDy),
    1e-6,
  );
  const neckShoulderAngleDeg =
    (Math.acos(clamp(dotProduct / magnitudeProduct, -1, 1)) * 180) / Math.PI;
  const lateralDeviation = Math.abs(90 - neckShoulderAngleDeg);

  // Metrik 3: konversi penurunan postur menjadi estimasi sudut efektif 0°-90°.
  // Tanpa kalibrasi: baseNeckRatio default ergonomis (0.45) dan lebar bahu frame
  // ini sebagai acuan sehingga leanForward = 0.
  const baseNeckRatio = Math.max(calibration?.baseNeckRatio ?? DEFAULT_BASE_NECK_RATIO, 0.15);
  const baseShoulderWidth = Math.max(calibration?.baseShoulderWidth ?? shoulderWidth, 0.08);
  const slouchDrop = Math.max(0, (baseNeckRatio - neckRatio) / baseNeckRatio);
  const leanForward = Math.max(0, (shoulderWidth - baseShoulderWidth) / baseShoulderWidth);

  const rawAngleDeg = clamp(90 - slouchDrop * 85 - leanForward * 45 - lateralDeviation, 30, 90);

  return {
    hasReliablePose: true,
    avgConfidence,
    angleDeg: Math.round(rawAngleDeg),
    neckRatio: Number(neckRatio.toFixed(3)),
    shoulderWidth: Number(shoulderWidth.toFixed(3)),
    lateralDeviation: Number(lateralDeviation.toFixed(1)),
  };
}

export function isPostureSlouching(
  angleDeg: number,
  calibration: PostureCalibration | null,
): boolean {
  if (angleDeg < SLOUCH_ABSOLUTE_ANGLE_THRESHOLD_DEG) {
    return true;
  }
  if (calibration && calibration.thetaBase - angleDeg > SLOUCH_CALIBRATION_DEVIATION_DEG) {
    return true;
  }
  return false;
}

const STATUS_STROKE_COLORS: Record<PostureStatus, string> = {
  IDLE: '#7E8885',
  CALIBRATING: '#558B7B',
  GOOD: '#3F7265',
  SLOUCHING: '#F7C948',
  LOW_LIGHT: '#9EA8A5',
  CAMERA_DENIED: '#E11D48',
};

/**
 * Menggambar titik bahu, telinga, hidung, dan garis panduan postur langsung
 * ke elemen `<canvas>` via `useRef` tanpa menyentuh React state.
 */
export function drawPostureOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: NormalizedLandmark[] | undefined,
  status: PostureStatus,
): void {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length <= POSE_LANDMARK_INDEX.RIGHT_SHOULDER) {
    return;
  }

  const nose = landmarks[POSE_LANDMARK_INDEX.NOSE];
  const leftEar = landmarks[POSE_LANDMARK_INDEX.LEFT_EAR];
  const rightEar = landmarks[POSE_LANDMARK_INDEX.RIGHT_EAR];
  const leftShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
  const rightShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];

  const strokeColor = STATUS_STROKE_COLORS[status];
  const toPx = (pt: NormalizedLandmark) => ({
    x: pt.x * width,
    y: pt.y * height,
  });

  const ls = toPx(leftShoulder);
  const rs = toPx(rightShoulder);
  const le = toPx(leftEar);
  const re = toPx(rightEar);
  const ns = toPx(nose);

  const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const earMid = { x: (le.x + re.x) / 2, y: (le.y + re.y) / 2 };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Garis bahu
  if (
    getVisibility(leftShoulder) >= MIN_LANDMARK_CONFIDENCE &&
    getVisibility(rightShoulder) >= MIN_LANDMARK_CONFIDENCE
  ) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ls.x, ls.y);
    ctx.lineTo(rs.x, rs.y);
    ctx.stroke();

    // Garis sumbu leher/kepala terhadap bahu
    if (
      getVisibility(leftEar) >= MIN_LANDMARK_CONFIDENCE &&
      getVisibility(rightEar) >= MIN_LANDMARK_CONFIDENCE
    ) {
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(shoulderMid.x, shoulderMid.y);
      ctx.lineTo(earMid.x, earMid.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Titik landmark utama (bahu, telinga, hidung)
  const keyPoints = [
    { pt: ls, vis: getVisibility(leftShoulder), radius: 5.5 },
    { pt: rs, vis: getVisibility(rightShoulder), radius: 5.5 },
    { pt: le, vis: getVisibility(leftEar), radius: 4.5 },
    { pt: re, vis: getVisibility(rightEar), radius: 4.5 },
    { pt: ns, vis: getVisibility(nose), radius: 4 },
  ];

  for (const item of keyPoints) {
    if (item.vis < MIN_LANDMARK_CONFIDENCE) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(item.pt.x, item.pt.y, item.radius + 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.arc(item.pt.x, item.pt.y, item.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
