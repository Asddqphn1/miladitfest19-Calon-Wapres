/**
 * Self-check logika deteksi postur (forward slouch vs miring kiri/kanan).
 * Jalankan: node --experimental-strip-types selfcheck-posture.mjs
 */
import assert from 'node:assert/strict';
import {
  DEFAULT_BASE_NECK_RATIO,
  evaluatePostureFrame,
  isPostureSlouching,
} from './src/utils/postureGeometry.ts';

const lm = (x, y, visibility = 0.9) => ({ x, y, visibility });
const mkPose = ({
  noseY,
  earY,
  earMidX = 0.5,
  shoulderY,
  leftShoulderX = 0.35,
  rightShoulderX = 0.65,
  earVis = 0.9,
  noseVis = 0.9,
}) => {
  const l = [];
  l[0] = lm(earMidX, noseY, noseVis);
  l[7] = lm(earMidX - 0.04, earY, earVis);
  l[8] = lm(earMidX + 0.04, earY, earVis);
  l[11] = lm(leftShoulderX, shoulderY);
  l[12] = lm(rightShoulderX, shoulderY);
  return l;
};

const calibration = {
  thetaBase: 87,
  baseNeckRatio: 0.45,
  baseShoulderWidth: 0.3,
  calibratedAt: new Date().toISOString(),
};

// 1. Duduk tegak: neckRatio 0.433, lateral ~0, sudut tinggi, tidak dianggap bungkuk.
const upright = evaluatePostureFrame(
  mkPose({ noseY: 0.42, earY: 0.42, shoulderY: 0.55 }),
  calibration,
);
assert.equal(upright.hasReliablePose, true);
assert.ok(Math.abs(upright.neckRatio - 0.433) < 0.001, `neckRatio: ${upright.neckRatio}`);
assert.ok(upright.lateralDeviation < 1, `lateralDeviation: ${upright.lateralDeviation}`);
assert.ok(upright.angleDeg >= 84, `angleDeg: ${upright.angleDeg}`);
assert.equal(isPostureSlouching(upright.angleDeg, calibration), false, 'tegak tidak boleh slouch');

// 2. Membungkuk lurus ke depan: kepala turun ke 0.52, bahu melebar ke 0.36.
//    Kasus bug lama: sudut 2D bahu-hidung tetap ~90°, tapi metrik baru harus mendeteksi.
const slouched = evaluatePostureFrame(
  mkPose({ noseY: 0.52, earY: 0.52, shoulderY: 0.55, leftShoulderX: 0.32, rightShoulderX: 0.68 }),
  calibration,
);
assert.equal(slouched.angleDeg, 30, `angleDeg: ${slouched.angleDeg} (clamp bawah)`);
assert.equal(isPostureSlouching(slouched.angleDeg, calibration), true, 'bungkuk harus terdeteksi');

// 3. Bungkuk sedang: neckRatio 0.167 → sudut harus jauh di bawah 70°.
const mild = evaluatePostureFrame(mkPose({ noseY: 0.5, earY: 0.5, shoulderY: 0.55 }), calibration);
assert.ok(mild.angleDeg < 70, `angleDeg: ${mild.angleDeg}`);
assert.equal(isPostureSlouching(mild.angleDeg, calibration), true);

// 4. Miring kiri/kanan tetap terdeteksi lewat lateralDeviation (kepala geser samping).
const tilted = evaluatePostureFrame(
  mkPose({ noseY: 0.42, earY: 0.42, earMidX: 0.56, shoulderY: 0.55 }),
  calibration,
);
assert.ok(tilted.lateralDeviation > 15, `lateralDeviation: ${tilted.lateralDeviation}`);
assert.ok(tilted.angleDeg < upright.angleDeg, `tilt angle: ${tilted.angleDeg}`);
assert.equal(isPostureSlouching(tilted.angleDeg, calibration), true);

// 5. Tanpa kalibrasi: default baseNeckRatio 0.45 → tegak aman, bungkuk tetap terdeteksi.
const uncalUpright = evaluatePostureFrame(
  mkPose({ noseY: 0.42, earY: 0.42, shoulderY: 0.55 }),
  null,
);
assert.equal(isPostureSlouching(uncalUpright.angleDeg, null), false);
const uncalSlouched = evaluatePostureFrame(
  mkPose({ noseY: 0.51, earY: 0.51, shoulderY: 0.55 }),
  null,
);
assert.equal(isPostureSlouching(uncalSlouched.angleDeg, null), true);

// 6. Telinga tak terlihat → fallback hidung, hasil tetap finite.
const noEars = evaluatePostureFrame(
  mkPose({ noseY: 0.52, earY: 0.52, earVis: 0.2, shoulderY: 0.55 }),
  calibration,
);
assert.equal(noEars.hasReliablePose, true);
assert.ok(Number.isFinite(noEars.angleDeg));

// 7. Keyakinan rendah / landmark kurang → pose tidak reliabel.
const lowConf = evaluatePostureFrame(
  mkPose({ noseY: 0.42, earY: 0.42, shoulderY: 0.55, earVis: 0.2, noseVis: 0.2 }),
  calibration,
);
assert.equal(lowConf.hasReliablePose, false);
assert.equal(evaluatePostureFrame([], calibration).hasReliablePose, false);

// 8. Kasus degenerat (kepala tepat di titik tengah bahu) tidak menghasilkan NaN.
const degenerate = evaluatePostureFrame(
  mkPose({ noseY: 0.55, earY: 0.55, shoulderY: 0.55 }),
  calibration,
);
assert.ok(Number.isFinite(degenerate.angleDeg), `degenerate angle: ${degenerate.angleDeg}`);

assert.equal(DEFAULT_BASE_NECK_RATIO, 0.45);
console.log('All posture geometry self-checks passed.');
console.log(
  JSON.stringify(
    {
      upright: upright.angleDeg,
      slouched: slouched.angleDeg,
      mild: mild.angleDeg,
      tilted: tilted.angleDeg,
    },
    null,
    2,
  ),
);
