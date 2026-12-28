import { useEffect, useState } from "react";

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 按时间表推进一幕动画；返回已走过的步数。减少动态效果时直接给最后一步。 */
export function useSceneStep(timeline: readonly number[]): number {
  const [step, setStep] = useState(() => (prefersReducedMotion() ? timeline.length : 0));
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timers = timeline.map((at, index) => setTimeout(() => setStep(index + 1), at));
    return () => timers.forEach(clearTimeout);
  }, [timeline]);
  return step;
}
