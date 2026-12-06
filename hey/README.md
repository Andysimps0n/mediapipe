# Focus Flow (hey)

A Pomodoro timer with a drowsiness guard. Turn on the camera and, if your eyes stay closed for 1.5 seconds, the timer pauses and an alarm plays. Open your eyes and it picks up where it left off.

## Run locally

```bash
npm install
npm run dev
```

## Files

- `src/App.tsx`: timer, presets and UI
- `src/useEyeTracker.ts`: webcam + MediaPipe Face Landmarker; reports `isDrowsy` and how close you are to it
- `src/useAlarm.ts`: loops `public/music.mp3` while the alarm is on

Shortcut: **Space** starts or pauses the timer.
