import { useEffect, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision';

// Keep the wasm version in sync with @mediapipe/tasks-vision in package.json.
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.34/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// One model per page, shared by every mount (StrictMode mounts twice in dev).
let landmarkerPromise: Promise<FaceLandmarker> | null = null;

function getLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      const create = (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          outputFaceBlendshapes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
        });
      try {
        return await create('GPU');
      } catch {
        return await create('CPU'); // Some laptops/browsers have no WebGL2.
      }
    })();
    landmarkerPromise.catch(() => {
      landmarkerPromise = null; // Allow a retry next time the camera is turned on.
    });
  }
  return landmarkerPromise;
}

export type TrackerStatus = 'off' | 'starting' | 'no-face' | 'tracking' | 'error';

interface EyeTrackerOptions {
  enabled: boolean;
  /** Average eyeBlink score above which the eyes count as closed (0–1). */
  closedThreshold?: number;
  /** How long the eyes must stay closed before `isDrowsy` turns on. */
  drowsyAfterMs?: number;
  /** Called on every processed frame with the face landmarks (or null). */
  onLandmarks?: (landmarks: NormalizedLandmark[] | null, video: HTMLVideoElement) => void;
}

/**
 * Webcam + MediaPipe face tracking. Owns the camera stream and the detection loop,
 * and cleans both up when `enabled` turns off or the component unmounts.
 */
export function useEyeTracker({
  enabled,
  closedThreshold = 0.5,
  drowsyAfterMs = 1500,
  onLandmarks,
}: EyeTrackerOptions) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onLandmarksRef = useRef(onLandmarks);
  onLandmarksRef.current = onLandmarks;

  const [status, setStatus] = useState<TrackerStatus>('off');
  const [isDrowsy, setIsDrowsy] = useState(false);
  const [closedProgress, setClosedProgress] = useState(0); // 0 → 1 while eyes stay closed
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setStatus('off');
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;

    // Per-session values live in plain variables, so the loop never reads stale React state.
    let lastVideoTime = -1;
    let lastTimestamp = 0;
    let closedMs = 0;
    let drowsy = false;
    let lastProgress = -1;
    let lastStatus: TrackerStatus | null = null;

    const report = (next: TrackerStatus) => {
      if (next !== lastStatus) {
        lastStatus = next;
        setStatus(next);
      }
    };

    report('starting');
    setError(null);

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (cancelled) return;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const landmarker = await getLandmarker();
        if (cancelled) return;
        lastTimestamp = performance.now();

        const loop = () => {
          if (cancelled) return;
          rafId = requestAnimationFrame(loop);

          // Only run the model when the camera produced a new frame.
          if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
          lastVideoTime = video.currentTime;

          const now = performance.now();
          const delta = Math.min(now - lastTimestamp, 200); // Ignore long gaps (e.g. tab in background).
          lastTimestamp = now;

          const result = landmarker.detectForVideo(video, now);
          onLandmarksRef.current?.(result.faceLandmarks?.[0] ?? null, video);

          const shapes = result.faceBlendshapes?.[0]?.categories;
          if (!shapes) {
            // Face lost (looked away, head dropped): keep the current state instead of resetting it.
            report('no-face');
            return;
          }
          report('tracking');

          const score = (name: string) => shapes.find((c) => c.categoryName === name)?.score ?? 0;
          const blink = (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2;
          closedMs = blink > closedThreshold ? closedMs + delta : 0;

          const nextDrowsy = closedMs >= drowsyAfterMs;
          if (nextDrowsy !== drowsy) {
            drowsy = nextDrowsy;
            setIsDrowsy(drowsy);
          }

          // Quantized so React re-renders ~20 times per closure, not every frame.
          const progress = Math.round(Math.min(1, closedMs / drowsyAfterMs) * 20) / 20;
          if (progress !== lastProgress) {
            lastProgress = progress;
            setClosedProgress(progress);
          }
        };
        loop();
      } catch (err) {
        if (cancelled) return;
        console.error('Eye tracker failed:', err);
        const denied = err instanceof DOMException && err.name === 'NotAllowedError';
        setError(denied ? 'Camera permission denied' : 'Could not start the camera');
        report('error');
        stream?.getTracks().forEach((t) => t.stop());
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
      const video = videoRef.current;
      if (video) {
        onLandmarksRef.current?.(null, video); // Let overlays clear themselves.
        video.srcObject = null;
      }
      setIsDrowsy(false);
      setClosedProgress(0);
    };
  }, [enabled, closedThreshold, drowsyAfterMs]);

  return { videoRef, status, isDrowsy, closedProgress, error };
}
