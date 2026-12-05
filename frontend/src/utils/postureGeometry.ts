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

export interface PostureMetricsFrame {
  hasReliablePose: boolean;
  avgConfidence: number;
  angleDeg: number;
  verticalRatio: number;
}

function getVisibility(landmark: NormalizedLandmark | undefined): number {
  if (!landmark) return 0;
  return typeof landmark.visibility === 'number' ? landmark.visibility : 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Mengevaluasi postur duduk dari landmark bahu, telinga, dan hidung.
 * Sudut ~85° berarti tegak; membungkuk menurunkan rasio jarak vertikal telinga-bahu
 * sehingga sudut turun di bawah 70°.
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
      verticalRatio: 0,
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
      verticalRatio: 0,
    };
  }

  const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
  const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;
  const shoulderWidth = Math.max(
    Math.hypot(leftShoulder.x - rightShoulder.x, leftShoulder.y - rightShoulder.y),
    0.08,
  );

  // Gunakan rata-rata telinga jika terlihat baik; fallback ke posisi kepala/hidung bila salah satu telinga tertutup.
  const headX =
    earVis >= MIN_LANDMARK_CONFIDENCE ? (leftEar.x + rightEar.x) / 2 : nose.x;
  const headY =
    earVis >= MIN_LANDMARK_CONFIDENCE ? (leftEar.y + rightEar.y) / 2 : nose.y;

  // Jarak vertikal positif (kepala di atas bahu pada koordinat gambar Y-down).
  const verticalLift = Math.max(0, shoulderMidY - headY);
  const verticalRatio = verticalLift / shoulderWidth;
  const horizontalOffset = Math.abs(headX - shoulderMidX) / shoulderWidth;

  // Proyeksi sudut ergonomis 0°-90°:
  // - Dengan kalibrasi: bandingkan perubahan verticalRatio terhadap baseVerticalRatio.
  // - Tanpa kalibrasi: gunakan rasio default ergonomis kamera laptop (~0.48-0.55).
  const referenceRatio = calibration?.baseVerticalRatio ?? 0.48;
  const ratioFactor = clamp(verticalRatio / Math.max(referenceRatio, 0.15), 0.35, 1.15);

  const baseAngle = calibration ? calibration.thetaBase : 84;
  const angleFromRatio = baseAngle * ratioFactor;
  const lateralPenalty = horizontalOffset * 18;
  const rawAngleDeg = clamp(angleFromRatio - lateralPenalty, 30, 90);

  return {
    hasReliablePose: true,
    avgConfidence,
    angleDeg: Math.round(rawAngleDeg),
    verticalRatio: Number(verticalRatio.toFixed(3)),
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
  IDLE: '#64748B',
  CALIBRATING: '#0D9488',
  GOOD: '#10B981',
  SLOUCHING: '#F59E0B',
  LOW_LIGHT: '#94A3B8',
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
