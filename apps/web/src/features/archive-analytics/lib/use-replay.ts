import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '@/shared/lib/motion';

const STEP_MS = 180;
const MIN_MS = 900;
const MAX_MS = 2600;

/**
 * 0 에서 steps 까지 차례로 센다. 처음 한 번 저절로 재생하고, replay 로 다시 재생한다.
 * 움직임 줄이기에서는 처음부터 끝난 값이다.
 */
export function useReplay(steps: number) {
  const [run, setRun] = useState(0);
  const [step, setStep] = useState(() =>
    prefersReducedMotion() ? Infinity : 0,
  );

  useEffect(() => {
    if (prefersReducedMotion()) {
      setStep(Infinity);
      return;
    }
    const duration = Math.min(MAX_MS, Math.max(MIN_MS, steps * STEP_MS));
    let start: number | undefined;
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now;
      const progress = (now - start) / duration;
      // 끝난 뒤에는 날짜가 늘어도 모두 보이도록 무한대로 둔다
      setStep(progress >= 1 ? Infinity : Math.floor(progress * (steps + 1)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
    // 항목을 새로 읽어 날짜 수가 바뀌어도 다시 재생하지 않는다
  }, [run]);

  return {
    step,
    playing: step !== Infinity,
    replay: () => setRun((n) => n + 1),
  };
}
