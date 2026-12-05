import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Crosshair,
  Loader2,
  ShieldCheck,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { playPostureChime, resetAudioCooldown, unlockAudioContext } from '@/lib/audioAlert';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import type { PostureStatus } from '@/types';
import {
  CALIBRATION_DURATION_MS,
  DEFAULT_BASE_NECK_RATIO,
  drawPostureOverlay,
  evaluatePostureFrame,
  isPostureSlouching,
  LOW_LIGHT_DEBOUNCE_MS,
  SLOUCH_DEBOUNCE_MS,
} from '@/utils/postureGeometry';

const FRAME_INTERVAL_MS = 100; // ~10 FPS untuk menjaga CPU <30%
const UI_METRICS_SYNC_MS = 250;
const MEDIAPIPE_WASM_BASE_PATH = '/mediapipe/wasm';
const POSE_MODEL_ASSET_PATH = '/mediapipe/pose_landmarker_lite.task';

const STATUS_BADGE_MAP: Record<
  PostureStatus,
  { label: string; variant: 'neutral' | 'default' | 'success' | 'warning' | 'danger' }
> = {
  IDLE: { label: 'Kamera Nonaktif', variant: 'neutral' },
  CALIBRATING: { label: 'Kalibrasi 5 Detik...', variant: 'default' },
  GOOD: { label: 'Postur Ergonomis', variant: 'success' },
  SLOUCHING: { label: 'Peringatan Membungkuk', variant: 'warning' },
  LOW_LIGHT: { label: 'Cahaya Redup • Dijeda', variant: 'warning' },
  CAMERA_DENIED: { label: 'Mode Tanpa Kamera', variant: 'neutral' },
};

function mapMediaErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Izin akses kamera ditolak. Anda tetap bisa menggunakan mode tanpa kamera atau mengizinkan kamera dari ikon gembok di address bar browser.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'Perangkat webcam tidak ditemukan di perangkat ini.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'Kamera sedang digunakan oleh aplikasi lain (Zoom/Meet/OBS). Tutup aplikasi tersebut lalu coba lagi.';
    }
  }
  return 'Gagal mengaktifkan kamera. Pastikan browser mengizinkan akses webcam.';
}

async function createLocalPoseLandmarker(): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE_PATH);
  try {
    return await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: POSE_MODEL_ASSET_PATH,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  } catch {
    // Fallback otomatis ke CPU WASM bila WebGL/GPU tidak tersedia
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: POSE_MODEL_ASSET_PATH,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }
}

export function PostureCam() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const lastInferTimeRef = useRef(0);
  const lastVideoTimestampRef = useRef(0);
  const lastUiSyncRef = useRef(0);
  const fpsWindowStartRef = useRef(0);
  const fpsCounterRef = useRef(0);
  const smoothedAngleRef = useRef<number | null>(null);

  const calibrationStartRef = useRef<number | null>(null);
  const calibrationSamplesRef = useRef<
    Array<{ angleDeg: number; neckRatio: number; shoulderWidth: number }>
  >([]);
  const slouchStartRef = useRef<number | null>(null);
  const lowLightStartRef = useRef<number | null>(null);
  const lastSampleRecordedAtRef = useRef(0);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isInitializingCam, setIsInitializingCam] = useState(false);
  const [cameraErrorMessage, setCameraErrorMessage] = useState<string | null>(null);
  const [liveFps, setLiveFps] = useState(0);
  const [liveAngleDeg, setLiveAngleDeg] = useState<number | null>(null);
  const [slouchHoldSec, setSlouchHoldSec] = useState(0);
  const [calibrationCountdownSec, setCalibrationCountdownSec] = useState(0);
  const [simulatedPosture, setSimulatedPosture] = useState<'GOOD' | 'SLOUCHING'>('GOOD');

  const postureStatus = useAppStore((state) => state.postureStatus);
  const calibration = useAppStore((state) => state.calibration);
  const goodPosturePct = useAppStore((state) => state.good_posture_pct);
  const slouchCount = useAppStore((state) => state.slouch_count);
  const isAudioMuted = useAppStore((state) => state.isAudioMuted);
  const isSimulatedPostureMode = useAppStore((state) => state.isSimulatedPostureMode);

  const setPostureStatus = useAppStore((state) => state.setPostureStatus);
  const setCalibration = useAppStore((state) => state.setCalibration);
  const recordPostureSample = useAppStore((state) => state.recordPostureSample);
  const incrementSlouchCount = useAppStore((state) => state.incrementSlouchCount);
  const toggleAudioMuted = useAppStore((state) => state.toggleAudioMuted);
  const setSimulatedPostureMode = useAppStore((state) => state.setSimulatedPostureMode);

  const stopCameraResources = useCallback((nextStatus: PostureStatus = 'IDLE') => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
    }

    calibrationStartRef.current = null;
    calibrationSamplesRef.current = [];
    slouchStartRef.current = null;
    lowLightStartRef.current = null;
    smoothedAngleRef.current = null;
    lastInferTimeRef.current = 0;
    fpsCounterRef.current = 0;
    fpsWindowStartRef.current = 0;

    if (isMountedRef.current) {
      setIsCameraActive(false);
      setLiveFps(0);
      setLiveAngleDeg(null);
      setSlouchHoldSec(0);
      setCalibrationCountdownSec(0);
      setPostureStatus(nextStatus);
    }
  }, [setPostureStatus]);

  const handleSlouchEvaluation = useCallback(
    (now: number, isSlouching: boolean) => {
      const state = useAppStore.getState();

      if (now - lastSampleRecordedAtRef.current >= 1000) {
        lastSampleRecordedAtRef.current = now;
        recordPostureSample(!isSlouching);
      }

      if (isSlouching) {
        if (slouchStartRef.current === null) {
          slouchStartRef.current = now;
        }
        const elapsedMs = now - slouchStartRef.current;
        setSlouchHoldSec(Math.min(5, Number((elapsedMs / 1000).toFixed(1))));

        if (elapsedMs >= SLOUCH_DEBOUNCE_MS) {
          if (state.postureStatus !== 'SLOUCHING') {
            setPostureStatus('SLOUCHING');
            incrementSlouchCount();
          }
          playPostureChime(state.isAudioMuted);
        } else if (state.postureStatus !== 'GOOD' && state.postureStatus !== 'SLOUCHING') {
          setPostureStatus('GOOD');
        }
      } else {
        slouchStartRef.current = null;
        setSlouchHoldSec(0);
        if (state.postureStatus !== 'GOOD') {
          setPostureStatus('GOOD');
        }
      }
    },
    [incrementSlouchCount, recordPostureSample, setPostureStatus],
  );

  const runPoseFrameLoop = useCallback(
    (now: number) => {
      if (!isMountedRef.current || !streamRef.current) {
        return;
      }

      rafIdRef.current = window.requestAnimationFrame(runPoseFrameLoop);

      if (now - lastInferTimeRef.current < FRAME_INTERVAL_MS) {
        return;
      }

      const videoEl = videoRef.current;
      const canvasEl = canvasRef.current;
      const landmarker = landmarkerRef.current;

      if (!videoEl || !canvasEl || !landmarker || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
        return;
      }

      lastInferTimeRef.current = now;

      if (canvasEl.width !== videoEl.videoWidth || canvasEl.height !== videoEl.videoHeight) {
        canvasEl.width = videoEl.videoWidth;
        canvasEl.height = videoEl.videoHeight;
      }

      // Hitung FPS aktual tiap 1 detik
      if (fpsWindowStartRef.current === 0) {
        fpsWindowStartRef.current = now;
      }
      fpsCounterRef.current += 1;
      if (now - fpsWindowStartRef.current >= 1000) {
        const measuredFps = Math.round(
          (fpsCounterRef.current * 1000) / (now - fpsWindowStartRef.current),
        );
        setLiveFps(measuredFps);
        fpsCounterRef.current = 0;
        fpsWindowStartRef.current = now;
      }

      const monotonicTs = Math.max(Math.floor(now), lastVideoTimestampRef.current + 1);
      lastVideoTimestampRef.current = monotonicTs;

      let primaryPoseLandmarks;
      try {
        const detection = landmarker.detectForVideo(videoEl, monotonicTs);
        primaryPoseLandmarks = detection.landmarks?.[0];
      } catch {
        return;
      }

      const storeState = useAppStore.getState();
      const frame = evaluatePostureFrame(primaryPoseLandmarks, storeState.calibration);
      const ctx = canvasEl.getContext('2d');

      if (!frame.hasReliablePose) {
        if (lowLightStartRef.current === null) {
          lowLightStartRef.current = now;
        }
        const darkDuration = now - lowLightStartRef.current;
        slouchStartRef.current = null;

        if (darkDuration >= LOW_LIGHT_DEBOUNCE_MS) {
          if (storeState.postureStatus !== 'LOW_LIGHT' && calibrationStartRef.current === null) {
            setPostureStatus('LOW_LIGHT');
          }
          setSlouchHoldSec(0);
        }

        if (ctx) {
          drawPostureOverlay(
            ctx,
            canvasEl.width,
            canvasEl.height,
            primaryPoseLandmarks,
            storeState.postureStatus,
          );
        }
        return;
      }

      lowLightStartRef.current = null;

      // Exponential Moving Average agar pembacaan sudut stabil tidak berkedip liar
      const smoothed =
        smoothedAngleRef.current === null
          ? frame.angleDeg
          : smoothedAngleRef.current * 0.65 + frame.angleDeg * 0.35;
      smoothedAngleRef.current = smoothed;
      const roundedAngle = Math.round(smoothed);

      // Mode Kalibrasi 5 Detik
      if (calibrationStartRef.current !== null) {
        calibrationSamplesRef.current.push({
          angleDeg: roundedAngle,
          neckRatio: frame.neckRatio,
          shoulderWidth: frame.shoulderWidth,
        });

        const elapsedCalib = now - calibrationStartRef.current;
        const remainingSec = Math.max(
          0,
          Math.ceil((CALIBRATION_DURATION_MS - elapsedCalib) / 1000),
        );

        if (now - lastUiSyncRef.current >= UI_METRICS_SYNC_MS) {
          lastUiSyncRef.current = now;
          setLiveAngleDeg(roundedAngle);
          setCalibrationCountdownSec(remainingSec);
        }

        if (ctx) {
          drawPostureOverlay(ctx, canvasEl.width, canvasEl.height, primaryPoseLandmarks, 'CALIBRATING');
        }

        if (elapsedCalib >= CALIBRATION_DURATION_MS) {
          const samples = calibrationSamplesRef.current;
          const sampleCount = Math.max(samples.length, 1);
          const avgAngle = Math.round(
            samples.reduce((sum, s) => sum + s.angleDeg, 0) / sampleCount,
          );
          const avgNeckRatio = Number(
            (samples.reduce((sum, s) => sum + s.neckRatio, 0) / sampleCount).toFixed(3),
          );
          const avgShoulderWidth = Number(
            (samples.reduce((sum, s) => sum + s.shoulderWidth, 0) / sampleCount).toFixed(3),
          );

          calibrationStartRef.current = null;
          calibrationSamplesRef.current = [];
          setCalibrationCountdownSec(0);
          const thetaBase = Math.max(avgAngle, 75);
          const baseNeckRatio = Math.max(avgNeckRatio, 0.15);
          setCalibration({
            thetaBase,
            baseNeckRatio,
            baseShoulderWidth: Math.max(avgShoulderWidth, 0.08),
            calibratedAt: new Date().toISOString(),
          });
          setPostureStatus('GOOD');
          toast.success(
            `Kalibrasi selesai! Acuan postur tegak: theta_base ${thetaBase}°, neck ratio ${baseNeckRatio}.`,
          );
        }
        return;
      }

      const slouchNow = isPostureSlouching(roundedAngle, storeState.calibration);
      handleSlouchEvaluation(now, slouchNow);

      if (now - lastUiSyncRef.current >= UI_METRICS_SYNC_MS) {
        lastUiSyncRef.current = now;
        setLiveAngleDeg(roundedAngle);
      }

      if (ctx) {
        drawPostureOverlay(
          ctx,
          canvasEl.width,
          canvasEl.height,
          primaryPoseLandmarks,
          useAppStore.getState().postureStatus,
        );
      }
    },
    [handleSlouchEvaluation, setCalibration, setPostureStatus],
  );

  const startCamera = useCallback(async () => {
    if (isInitializingCam || isCameraActive) return;

    await unlockAudioContext();
    setCameraErrorMessage(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'Browser Anda tidak mendukung WebRTC getUserMedia untuk akses kamera.';
      setCameraErrorMessage(msg);
      setPostureStatus('CAMERA_DENIED');
      toast.error(msg);
      return;
    }

    setIsInitializingCam(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      if (!isMountedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      if (!landmarkerRef.current) {
        landmarkerRef.current = await createLocalPoseLandmarker();
      }

      if (!isMountedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setSimulatedPostureMode(false);
      setIsCameraActive(true);
      setPostureStatus('GOOD');
      toast.success('AI Posture Guard aktif (100% lokal di browser).');

      rafIdRef.current = window.requestAnimationFrame(runPoseFrameLoop);
    } catch (error) {
      stopCameraResources('CAMERA_DENIED');
      const friendlyMessage = mapMediaErrorMessage(error);
      setCameraErrorMessage(friendlyMessage);
      toast.error(friendlyMessage);
    } finally {
      if (isMountedRef.current) {
        setIsInitializingCam(false);
      }
    }
  }, [
    isCameraActive,
    isInitializingCam,
    runPoseFrameLoop,
    setPostureStatus,
    setSimulatedPostureMode,
    stopCameraResources,
  ]);

  const handleStartCalibration = useCallback(async () => {
    await unlockAudioContext();

    if (isSimulatedPostureMode) {
      setCalibration({
        thetaBase: 82,
        baseNeckRatio: DEFAULT_BASE_NECK_RATIO,
        baseShoulderWidth: 0.25,
        calibratedAt: new Date().toISOString(),
      });
      setSimulatedPosture('GOOD');
      setPostureStatus('GOOD');
      toast.success('Kalibrasi mode simulasi selesai (theta_base: 82°).');
      return;
    }

    if (!isCameraActive) {
      toast.info('Aktifkan kamera terlebih dahulu sebelum melakukan kalibrasi postur.');
      return;
    }

    calibrationSamplesRef.current = [];
    calibrationStartRef.current = performance.now();
    slouchStartRef.current = null;
    setSlouchHoldSec(0);
    setCalibrationCountdownSec(5);
    setPostureStatus('CALIBRATING');
    toast.info('Duduk tegak dan tatap layar selama 5 detik untuk kalibrasi.');
  }, [isCameraActive, isSimulatedPostureMode, setCalibration, setPostureStatus]);

  // Pintasan rahasia Ctrl+Shift+S untuk Simulated Posture Mode (cadangan demo panggung)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        const nextEnabled = !useAppStore.getState().isSimulatedPostureMode;

        if (nextEnabled) {
          stopCameraResources('GOOD');
          setSimulatedPostureMode(true);
          setSimulatedPosture('GOOD');
          setLiveAngleDeg(82);
          setLiveFps(10);
          void unlockAudioContext();
          toast.info('Simulated Posture Mode aktif (Ctrl+Shift+S untuk keluar).');
        } else {
          setSimulatedPostureMode(false);
          slouchStartRef.current = null;
          setSlouchHoldSec(0);
          setLiveAngleDeg(null);
          setLiveFps(0);
          setPostureStatus('IDLE');
          toast.info('Simulated Posture Mode dinonaktifkan.');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setPostureStatus, setSimulatedPostureMode, stopCameraResources]);

  // Loop simulasi saat Simulated Posture Mode aktif
  useEffect(() => {
    if (!isSimulatedPostureMode) return;

    const timerId = window.setInterval(() => {
      const now = performance.now();
      const slouching = simulatedPosture === 'SLOUCHING';
      setLiveAngleDeg(slouching ? 56 : 82);
      setLiveFps(10);
      handleSlouchEvaluation(now, slouching);
    }, 250);

    return () => window.clearInterval(timerId);
  }, [handleSlouchEvaluation, isSimulatedPostureMode, simulatedPosture]);

  // Wajib matikan kamera & rilis PoseLandmarker saat komponen unmount / pindah halaman
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // Abaikan error penutupan runtime WASM
        }
        landmarkerRef.current = null;
      }
      resetAudioCooldown();
    };
  }, []);

  const statusMeta = STATUS_BADGE_MAP[postureStatus];
  const isSlouchWarning = postureStatus === 'SLOUCHING';

  return (
    <Card
      className={cn(
        'overflow-hidden transition-all duration-300',
        isSlouchWarning && 'ring-4 ring-amber-400/70 animate-pulse',
      )}
    >
      <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>AI Webcam Posture Guard</CardTitle>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            Deteksi bahu &amp; telinga lokal di browser (~10 FPS). Peringatan lembut aktif bila
            membungkuk &lt;70° selama &ge;5 detik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">
            <ShieldCheck className="h-3.5 w-3.5" />
            100% On-Device AI
          </Badge>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-600">
            {liveFps} FPS
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => {
              // Klik ikon speaker adalah gesture pengguna: sekalian buka AudioContext
              // agar chime peringatan berikutnya tidak diblokir autoplay policy.
              void unlockAudioContext();
              toggleAudioMuted();
            }}
            aria-label={isAudioMuted ? 'Nyalakan suara pengingat' : 'Bisukan suara pengingat'}
            title={isAudioMuted ? 'Suara dibisukan' : 'Suara pengingat aktif'}
          >
            {isAudioMuted ? (
              <VolumeX className="h-4 w-4 text-slate-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-teal-600" />
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
          <video
            ref={videoRef}
            playsInline
            muted
            className={cn(
              'h-full w-full scale-x-[-1] object-cover',
              !isCameraActive && 'hidden',
            )}
          />
          <canvas
            ref={canvasRef}
            className={cn(
              'pointer-events-none absolute inset-0 h-full w-full scale-x-[-1] object-cover',
              !isCameraActive && 'hidden',
            )}
          />

          {/* Overlay Kalibrasi 5 Detik */}
          {isCameraActive && postureStatus === 'CALIBRATING' && (
            <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between rounded-xl border border-teal-200 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-teal-900">
                <Crosshair className="h-4 w-4 animate-spin text-teal-600" />
                Duduk tegak menghadap layar untuk merekam acuan postur...
              </div>
              <span className="text-base font-bold tabular-nums text-teal-700">
                {calibrationCountdownSec} dtk
              </span>
            </div>
          )}

          {/* Overlay Cahaya Gelap / Low Confidence */}
          {isCameraActive && postureStatus === 'LOW_LIGHT' && (
            <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-900 shadow-sm">
              <Sun className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Pencahayaan terlalu redup atau bahu tidak terlihat jelas (&lt;50% keyakinan).
                Alarm postur dijeda sementara.
              </span>
            </div>
          )}

          {/* Overlay Peringatan Bungkuk */}
          {postureStatus === 'SLOUCHING' && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-950 shadow-sm">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                Postur terdeteksi membungkuk. Tegakkan bahu dan sejajarkan telinga Anda secara perlahan.
              </div>
              <span className="shrink-0 font-semibold tabular-nums text-amber-700">
                &ge;5 dtk
              </span>
            </div>
          )}

          {/* State Kamera Nonaktif / Error / Simulasi */}
          {!isCameraActive && (
            <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 px-6 text-center">
              {isInitializingCam ? (
                <div className="space-y-2">
                  <Loader2 className="mx-auto h-8 w-8 animate-spin text-teal-600" />
                  <p className="text-sm font-semibold text-slate-900">
                    Menyiapkan Kamera &amp; Model Pose Lokal...
                  </p>
                  <p className="text-xs text-slate-500">
                    Memuat MediaPipe Pose Landmarker Lite dari perangkat Anda (0 KB video dikirim).
                  </p>
                </div>
              ) : isSimulatedPostureMode ? (
                <div className="max-w-md space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-teal-100 text-teal-700">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      Simulated Posture Mode Aktif
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Gunakan tombol simulasi di bawah untuk menguji deteksi membungkuk 5 detik,
                      bingkai Soft Amber, dan chime Web Audio tanpa webcam fisik.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={simulatedPosture === 'GOOD' ? 'default' : 'outline'}
                      onClick={() => setSimulatedPosture('GOOD')}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Simulasi Tegak (82°)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={simulatedPosture === 'SLOUCHING' ? 'destructive' : 'outline'}
                      onClick={() => setSimulatedPosture('SLOUCHING')}
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Simulasi Bungkuk (56°)
                    </Button>
                  </div>
                </div>
              ) : postureStatus === 'CAMERA_DENIED' || cameraErrorMessage ? (
                <div className="max-w-md space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <CameraOff className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      Mode Tanpa Kamera Aktif
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {cameraErrorMessage ??
                        'Kamera belum diizinkan. Anda tetap dapat melanjutkan aktivitas tanpa pemantauan kamera.'}
                    </p>
                  </div>
                  <Button type="button" size="sm" onClick={() => void startCamera()}>
                    <Camera className="h-4 w-4" />
                    Coba Aktifkan Kamera
                  </Button>
                </div>
              ) : (
                <div className="max-w-md space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-teal-100 text-teal-700">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      Pemantauan Postur Siap Dinyalakan
                    </p>
                    <p className="text-xs leading-relaxed text-slate-500">
                      Semua pemrosesan AI berjalan 100% di browser. Tidak ada gambar atau video
                      yang diunggah ke server.
                    </p>
                  </div>
                  <Button type="button" onClick={() => void startCamera()}>
                    <Camera className="h-4 w-4" />
                    Aktifkan Kamera
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Metrik Real-Time (Wajib tabular-nums sesuai design.md) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-500">Sudut Postur</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {liveAngleDeg !== null ? `${liveAngleDeg}°` : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-500">Acuan theta_base</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {calibration ? `${calibration.thetaBase}°` : 'Default 70°'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-500">Postur Baik</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-700">
              {goodPosturePct.toFixed(1)}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-500">Bungkuk (&ge;5 dtk)</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {slouchCount}x
              {slouchHoldSec > 0 && slouchHoldSec < 5 ? (
                <span className="ml-1.5 text-xs font-normal text-amber-600">
                  ({slouchHoldSec}s)
                </span>
              ) : null}
            </p>
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {isCameraActive ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                stopCameraResources('IDLE');
                toast.info('Kamera dimatikan. Lampu indikator webcam kini padam.');
              }}
            >
              <CameraOff className="h-4 w-4" />
              Matikan Kamera
            </Button>
          ) : (
            <Button
              type="button"
              disabled={isInitializingCam}
              onClick={() => void startCamera()}
            >
              <Camera className="h-4 w-4" />
              {isInitializingCam ? 'Menghubungkan...' : 'Aktifkan Kamera'}
            </Button>
          )}

          <Button
            type="button"
            variant="secondary"
            disabled={(!isCameraActive && !isSimulatedPostureMode) || postureStatus === 'CALIBRATING'}
            onClick={() => void handleStartCalibration()}
          >
            <Crosshair className="h-4 w-4" />
            {calibration ? 'Kalibrasi Ulang (5 dtk)' : 'Mulai Kalibrasi (5 dtk)'}
          </Button>
        </div>

        <span className="text-[11px] text-slate-400">
          Lampu kamera otomatis mati saat keluar halaman
        </span>
      </CardFooter>
    </Card>
  );
}
