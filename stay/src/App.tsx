import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Timer, Play, Square, RotateCcw, Video, VideoOff, Trophy } from 'lucide-react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEyeTracker } from './useEyeTracker';
import { useAlarm } from './useAlarm';
import './index.css';

type Phase = 'ready' | 'countdown' | 'running' | 'stopped';
type StopReason = 'manual' | 'eyes' | null;

const ALARM_SRC = `${import.meta.env.BASE_URL}music.mp3`;
const COUNTDOWN_FROM = 3;
const COUNTDOWN_STEP_MS = 800;
const BEST_KEY = 'stay.best-ms';

function formatElapsed(ms: number) {
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  const tail = `${String(sec).padStart(min ? 2 : 1, '0')}.${String(cs).padStart(2, '0')}`;
  return min ? `${min}:${tail}` : tail;
}

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

export default function App() {
  const [phase, setPhase] = useState<Phase>('ready');
  const [stopReason, setStopReason] = useState<StopReason>(null);
  const [countdown, setCountdown] = useState(COUNTDOWN_FROM);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [bestMs, setBestMs] = useState(readBest);
  const [isNewBest, setIsNewBest] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);

  const startedAtRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Draw face landmarks as small dots over the video.
  const drawLandmarks = useCallback((landmarks: NormalizedLandmark[] | null, video: HTMLVideoElement) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!landmarks) return;
    ctx.fillStyle = 'rgba(249, 115, 22, 0.85)';
    for (const pt of landmarks) {
      ctx.beginPath();
      ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 1.2, 0, 2 * Math.PI);
      ctx.fill();
    }
  }, []);

  const { videoRef, status, isDrowsy, closedProgress, error } = useEyeTracker({
    enabled: cameraOn,
    onLandmarks: drawLandmarks,
  });

  // Alarm only matters during a run (or right after the eyes ended it).
  useAlarm(ALARM_SRC, isDrowsy && phase !== 'ready');

  const finish = useCallback(
    (reason: Exclude<StopReason, null>) => {
      const final = performance.now() - startedAtRef.current;
      setElapsedMs(final);
      setStopReason(reason);
      setPhase('stopped');
      if (final > bestMs) {
        setBestMs(final);
        setIsNewBest(true);
        try {
          localStorage.setItem(BEST_KEY, String(Math.round(final)));
        } catch {
          // Best score just won't persist.
        }
      }
    },
    [bestMs],
  );

  const startCountdown = () => {
    setElapsedMs(0);
    setStopReason(null);
    setIsNewBest(false);
    setCountdown(COUNTDOWN_FROM);
    setPhase('countdown');
  };

  const reset = () => {
    setPhase('ready');
    setElapsedMs(0);
    setStopReason(null);
    setIsNewBest(false);
  };

  // 3 → 2 → 1 → go.
  useEffect(() => {
    if (phase !== 'countdown') return;
    const id = setTimeout(() => {
      if (countdown > 1) {
        setCountdown((c) => c - 1);
      } else {
        startedAtRef.current = performance.now();
        setPhase('running');
      }
    }, COUNTDOWN_STEP_MS);
    return () => clearTimeout(id);
  }, [phase, countdown]);

  // Stopwatch loop (its own rAF handle, separate from the camera loop).
  useEffect(() => {
    if (phase !== 'running') return;
    let rafId = 0;
    const tick = () => {
      setElapsedMs(performance.now() - startedAtRef.current);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  // Eyes closed too long ends the run.
  useEffect(() => {
    if (isDrowsy && phase === 'running') finish('eyes');
  }, [isDrowsy, phase, finish]);

  const onMainButton = () => {
    if (phase === 'running') finish('manual');
    else if (phase !== 'countdown') startCountdown();
  };

  // Space = main button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      onMainButton();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const label =
    phase === 'countdown'
      ? 'Get ready'
      : phase === 'running'
        ? 'Keep your eyes open'
        : phase === 'stopped'
          ? stopReason === 'eyes'
            ? 'Eyes closed. Run over.'
            : 'Stopped'
          : 'Press start or Space';

  const statusText = { ready: 'READY', countdown: 'COUNT', running: 'RUNNING', stopped: 'STOPPED' }[phase];

  const cameraText = {
    off: 'Camera off',
    starting: 'Starting camera…',
    'no-face': 'No face found',
    tracking: 'Tracking eyes',
    error: error ?? 'Camera error',
  }[status];

  return (
    <div className={`app-container ${isDrowsy && phase !== 'ready' ? 'is-alert' : ''}`}>
      <div className="bg-decoration">
        <div className="bg-glow-orb" />
        <div className="bg-grid-overlay" />
      </div>

      <div className="main-content">
        <header className="header-section">
          <h1 className="header-title">Stay</h1>
          <p className="header-subtitle">How long can you keep your eyes open?</p>
        </header>

        <div className="webcam-card">
          <video ref={videoRef} autoPlay muted playsInline className="webcam-video" />
          <canvas ref={canvasRef} className="canvas-overlay" />

          {!cameraOn && (
            <button type="button" className="camera-cta" onClick={() => setCameraOn(true)}>
              <Video size={18} />
              Turn on camera
            </button>
          )}

          {cameraOn && (
            <div className={`camera-badge status-${status}`}>
              <span className="status-dot" />
              {cameraText}
            </div>
          )}

          {cameraOn && (
            <div className="eye-meter" aria-hidden>
              <div className="eye-meter-fill" style={{ width: `${closedProgress * 100}%` }} />
            </div>
          )}

          <AnimatePresence>
            {isDrowsy && phase !== 'ready' && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="alert-overlay">
                <span className="alert-text">WAKE UP!</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="timer-display-container">
          <div className="timer-label">
            <Timer className="icon-timer" />
            <span className="label-text">{label}</span>
          </div>

          <div className="timer-value-wrapper">
            <AnimatePresence mode="wait" initial={false}>
              {phase === 'countdown' ? (
                <motion.div
                  key={`countdown-${countdown}`}
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 1.4, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="timer-number countdown-active"
                >
                  {countdown}
                </motion.div>
              ) : (
                <motion.div
                  key="time"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, scale: phase === 'stopped' ? 1.06 : 1 }}
                  className={`timer-number ${phase === 'stopped' ? 'is-stopped' : ''}`}
                >
                  {formatElapsed(elapsedMs)}
                  <span className="unit">s</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="result-line">
            {phase === 'stopped' && isNewBest && (
              <motion.span initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="new-best">
                <Trophy size={12} /> New best
              </motion.span>
            )}
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Best</div>
            <div className="stat-value">{bestMs ? `${formatElapsed(bestMs)}s` : '—'}</div>
          </div>

          <div className="action-group">
            <button
              type="button"
              onClick={onMainButton}
              className={`main-button ${phase === 'running' ? 'is-running' : ''}`}
              disabled={phase === 'countdown'}
              aria-label={phase === 'running' ? 'Stop' : 'Start'}
            >
              {phase === 'countdown' ? (
                <div className="spinner" />
              ) : phase === 'running' ? (
                <Square size={26} fill="currentColor" />
              ) : (
                <Play size={30} fill="currentColor" style={{ marginLeft: 4 }} />
              )}
            </button>
            <div className="sub-actions">
              <button type="button" onClick={reset} className="icon-button" aria-label="Reset">
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={() => setCameraOn((on) => !on)}
                className={`icon-button ${cameraOn ? 'is-on' : ''}`}
                aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
              >
                {cameraOn ? <Video size={16} /> : <VideoOff size={16} />}
              </button>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Status</div>
            <div className={`stat-value status-text text-${phase}`}>{statusText}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
