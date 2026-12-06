import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, RotateCcw, Coffee, Brain, Armchair, Video, VideoOff } from 'lucide-react';
import { useEyeTracker } from './useEyeTracker';
import { useAlarm } from './useAlarm';

const PRESETS = [
  { id: 'pomodoro', label: 'Focus', minutes: 25, icon: Brain },
  { id: 'short', label: 'Short break', minutes: 5, icon: Coffee },
  { id: 'long', label: 'Long break', minutes: 15, icon: Armchair },
] as const;

type PresetId = (typeof PRESETS)[number]['id'];
type TimerMode = 'idle' | 'running' | 'paused' | 'done';

const ALARM_SRC = `${import.meta.env.BASE_URL}music.mp3`;
const RADIUS = 120;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const minutesOf = (id: PresetId) => PRESETS.find((p) => p.id === id)!.minutes;

function formatTime(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function App() {
  const [presetId, setPresetId] = useState<PresetId>('pomodoro');
  const [totalMs, setTotalMs] = useState(minutesOf('pomodoro') * 60_000);
  const [remainingMs, setRemainingMs] = useState(totalMs);
  const [mode, setMode] = useState<TimerMode>('idle');
  const [completed, setCompleted] = useState(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [pausedByDrowsiness, setPausedByDrowsiness] = useState(false);

  // The timer counts down to a fixed end time, so it never drifts the way a 1s setInterval does.
  const endAtRef = useRef(0);

  const { videoRef, status, isDrowsy, closedProgress, error } = useEyeTracker({ enabled: cameraOn });
  useAlarm(ALARM_SRC, isDrowsy);

  const start = useCallback(() => {
    endAtRef.current = Date.now() + remainingMs;
    setMode('running');
  }, [remainingMs]);

  const pause = useCallback(() => {
    setRemainingMs(Math.max(0, endAtRef.current - Date.now()));
    setMode('paused');
  }, []);

  const reset = useCallback(
    (id: PresetId = presetId) => {
      const ms = minutesOf(id) * 60_000;
      setTotalMs(ms);
      setRemainingMs(ms);
      setMode('idle');
      setPausedByDrowsiness(false);
    },
    [presetId],
  );

  const selectPreset = (id: PresetId) => {
    setPresetId(id);
    reset(id);
  };

  // Tick.
  useEffect(() => {
    if (mode !== 'running') return;
    const tick = () => {
      const left = endAtRef.current - Date.now();
      if (left <= 0) {
        setRemainingMs(0);
        setMode('done');
        if (presetId === 'pomodoro') setCompleted((n) => n + 1);
      } else {
        setRemainingMs(left);
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [mode, presetId]);

  // Eyes closed too long → pause and sound the alarm. Eyes open again → resume where you left off.
  useEffect(() => {
    if (isDrowsy && mode === 'running') {
      pause();
      setPausedByDrowsiness(true);
    } else if (!isDrowsy && pausedByDrowsiness) {
      setPausedByDrowsiness(false);
      if (mode === 'paused') start();
    }
  }, [isDrowsy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Show the countdown in the browser tab.
  useEffect(() => {
    document.title = mode === 'running' || mode === 'paused' ? `${formatTime(remainingMs)} · Focus Flow` : 'Focus Flow';
  }, [mode, remainingMs]);

  // Space toggles the timer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      if (mode === 'running') pause();
      else if (mode === 'done') reset();
      else start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, pause, reset, start]);

  const progress = totalMs > 0 ? 1 - remainingMs / totalMs : 0;
  const offset = CIRCUMFERENCE * (1 - progress);

  const statusLabel = isDrowsy
    ? 'Wake up!'
    : mode === 'running'
      ? PRESETS.find((p) => p.id === presetId)!.label
      : mode === 'paused'
        ? 'Paused'
        : mode === 'done'
          ? 'Done'
          : 'Ready';

  const cameraLabel = {
    off: 'Drowsiness guard off',
    starting: 'Starting camera…',
    'no-face': 'Looking for your face',
    tracking: 'Watching for drowsiness',
    error: error ?? 'Camera error',
  }[status];

  return (
    <div className={`app-container ${isDrowsy ? 'is-drowsy' : ''}`}>
      <main className="main-content">
        <header className="app-header">
          <h1 className="app-title">Focus Flow</h1>
          <p className="app-subtitle">
            {completed > 0 ? `${completed} focus session${completed > 1 ? 's' : ''} done today` : 'Stay focused. Stay awake.'}
          </p>
        </header>

        <nav className="preset-group" aria-label="Timer presets">
          {PRESETS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectPreset(id)}
              className={`preset-btn ${presetId === id ? 'is-selected' : ''}`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </nav>

        <div className="timer-section">
          <svg className="timer-svg" viewBox="0 0 320 320">
            <circle cx="160" cy="160" r={RADIUS} strokeWidth="8" fill="none" className="circle-bg" />
            <motion.circle
              cx="160"
              cy="160"
              r={RADIUS}
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              initial={false}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.3, ease: 'linear' }}
              className="circle-progress"
            />
          </svg>
          <div className="timer-display">
            <span className="time-numbers">{formatTime(remainingMs)}</span>
            <span className={`status-label ${isDrowsy ? 'alert' : ''}`}>{statusLabel}</span>
          </div>
        </div>

        <div className="controls-group">
          <button type="button" onClick={() => reset()} className="btn btn-secondary" aria-label="Reset timer">
            <RotateCcw size={22} />
          </button>
          <button
            type="button"
            onClick={mode === 'running' ? pause : mode === 'done' ? () => reset() : start}
            className={`btn btn-primary ${mode === 'running' ? 'is-active' : ''}`}
            aria-label={mode === 'running' ? 'Pause' : 'Start'}
          >
            {mode === 'running' ? (
              <Pause size={30} fill="currentColor" />
            ) : mode === 'done' ? (
              <RotateCcw size={28} />
            ) : (
              <Play size={30} fill="currentColor" style={{ marginLeft: 4 }} />
            )}
          </button>
          <button
            type="button"
            onClick={() => setCameraOn((on) => !on)}
            className={`btn btn-secondary ${cameraOn ? 'is-on' : ''}`}
            aria-label={cameraOn ? 'Turn off drowsiness guard' : 'Turn on drowsiness guard'}
          >
            {cameraOn ? <Video size={22} /> : <VideoOff size={22} />}
          </button>
        </div>

        <section className={`webcam-card ${cameraOn ? 'is-on' : ''}`}>
          <div className="webcam-frame">
            <video ref={videoRef} autoPlay muted playsInline className="webcam-video" />
            {!cameraOn && <div className="webcam-placeholder"><VideoOff size={18} /></div>}
            <AnimatePresence>
              {isDrowsy && (
                <motion.div
                  className="alert-overlay"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  <span className="alert-text">WAKE UP!</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="webcam-info">
            <span className={`webcam-status status-${status}`}>
              <span className="status-dot" />
              {cameraLabel}
            </span>
            <div className="eye-meter" aria-hidden>
              <div className="eye-meter-fill" style={{ width: `${closedProgress * 100}%` }} />
            </div>
            <span className="webcam-hint">
              {cameraOn ? 'Close your eyes for 1.5s and the timer pauses with an alarm.' : 'Turn on the camera to pause the timer when you doze off.'}
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
