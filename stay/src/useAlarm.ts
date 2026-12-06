import { useEffect, useRef } from 'react';

/** Loops an audio file while `active` is true. */
export function useAlarm(src: string, active: boolean) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(src);
    audio.loop = true;
    audio.preload = 'auto';
    audioRef.current = audio;
    return () => {
      audio.pause();
      audioRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (active) {
      audio.currentTime = 0;
      // Browsers block audio until the user has interacted with the page; ignore that case.
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [active]);
}
