import { useEffect, useRef, useState } from "react";

const BAR_COUNT = 18;
const SAMPLE_MS = 70;
/** 正常说话的均方根音量约 0.02–0.2；放大后开方，小声也看得见。 */
const LEVEL_GAIN = 5;
const MIN_BAR_SCALE = 0.12;

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** 录音时的实时音量条和计时：新声音从右边进来，和时间方向一致。 */
export function VoiceLevelMeter({ level, startedAt }: { level: () => number; startedAt: number }) {
  const bars = useRef<HTMLSpanElement>(null);
  const [elapsed, setElapsed] = useState("0:00");

  useEffect(() => {
    const history = Array.from({ length: BAR_COUNT }, () => 0);
    const timer = setInterval(() => {
      history.push(Math.min(1, Math.sqrt(level() * LEVEL_GAIN)));
      history.shift();
      const nodes = bars.current?.children ?? [];
      for (let index = 0; index < nodes.length; index += 1) {
        const scale = Math.max(MIN_BAR_SCALE, history[index] ?? 0);
        (nodes[index] as HTMLElement).style.transform = `scaleY(${scale})`;
      }
      setElapsed(formatElapsed(Date.now() - startedAt));
    }, SAMPLE_MS);
    return () => clearInterval(timer);
  }, [level, startedAt]);

  return (
    <>
      <span ref={bars} aria-hidden="true" className="flex h-4 items-center gap-[2px]">
        {Array.from({ length: BAR_COUNT }, (_, index) => (
          <span
            key={index}
            className="h-full w-[2px] rounded-full bg-brand transition-transform duration-75 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleY(${MIN_BAR_SCALE})` }}
          />
        ))}
      </span>
      <span className="min-w-8 text-center text-ui-sm text-foreground-subtle tabular-nums">
        {elapsed}
      </span>
    </>
  );
}
