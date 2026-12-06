# Stay

How long can you keep your eyes open? Start the stopwatch, turn on the camera, and the run ends when your eyes stay closed for 1.5 seconds (or when you press stop). Your best time is saved in the browser.

## Run locally

```bash
npm install
npm run dev
```

## Files

- `src/App.tsx`: stopwatch, countdown, best score and UI
- `src/useEyeTracker.ts`: webcam + MediaPipe Face Landmarker (same hook as `hey`)
- `src/useAlarm.ts`: loops `public/music.mp3` while your eyes are closed during a run

Shortcut: **Space** starts or stops a run.
