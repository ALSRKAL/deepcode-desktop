import { useEffect, useRef } from "react";
import {
  createEffortStars,
  effortStarSpeed,
  EFFORT_BOOST_MS,
  moveEffortStars,
  visibleStarCount,
} from "@/chat-input-toolbar/effortStarfield.js";
import { cn } from "@/components/lib/utils.js";

/** 切到后台标签再回来时，一帧可能跨很久；封顶避免星星瞬移。 */
const MAX_FRAME_SECONDS = 0.05;

/** 思考强度滑块（docs/specs/effort-slider.md）：真实的 range 输入在上层，星空只是装饰。 */
export function EffortSlider({
  index,
  count,
  label,
  valueText,
  onIndexChange,
}: {
  index: number;
  count: number;
  label: string;
  valueText: string;
  onIndexChange: (index: number) => void;
}) {
  const last = Math.max(0, count - 1);
  const level = last === 0 ? 1 : index / last;
  return (
    <div
      data-effort-level={level}
      className={cn(
        // 轨道、填充、刻度和手柄都从同一个比例推出位置；--thumb 与手柄直径一致才不会错位。
        "group/effort relative mt-2 h-7 rounded-full [--thumb:1.75rem]",
        "has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring has-[input:focus-visible]:ring-offset-2 has-[input:focus-visible]:ring-offset-menu",
      )}
      dir="ltr"
    >
      <div className="absolute inset-0 overflow-hidden rounded-full bg-surface">
        <div
          className="absolute inset-y-0 start-0 overflow-hidden rounded-full bg-[linear-gradient(90deg,#10b981_0%,#06b6d4_50%,#2f7bff_100%)] transition-[width] duration-200 ease-out motion-reduce:transition-none"
          style={{ width: `calc(var(--thumb) + (100% - var(--thumb)) * ${level})` }}
        >
          <EffortStarfield level={level} />
        </div>
        {count > 2
          ? Array.from({ length: count }, (_, step) => (
              <span
                key={step}
                aria-hidden="true"
                className={cn(
                  "absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full",
                  step <= index ? "bg-white/45" : "bg-foreground/25",
                )}
                style={{
                  left: `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${step / last})`,
                }}
              />
            ))
          : null}
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 size-7 rounded-full bg-white shadow-md transition-[left,scale] duration-200 ease-out group-active/effort:scale-90 motion-reduce:transition-none"
        style={{ left: `calc((100% - var(--thumb)) * ${level})` }}
      />
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={index}
        disabled={count < 2}
        aria-label={label}
        aria-valuetext={valueText}
        data-testid="chat-model-effort-slider"
        onChange={(event) => onIndexChange(Number(event.currentTarget.value))}
        // 菜单会用方向键移动选项、用点击关闭自己；滑块要自己处理。
        onKeyDown={(event) => {
          if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0 disabled:cursor-default [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none"
      />
    </div>
  );
}

function EffortStarfield({ level }: { level: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelRef = useRef(level);
  const changedAtRef = useRef(Number.NEGATIVE_INFINITY);
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (levelRef.current === level) return;
    levelRef.current = level;
    changedAtRef.current = performance.now();
    redrawRef.current();
  }, [level]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const stars = createEffortStars();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let previous = performance.now();

    const draw = (now: number) => {
      const ratio = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
      if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const speed = effortStarSpeed(levelRef.current, now - changedAtRef.current);
      const visible = visibleStarCount(levelRef.current);
      for (let i = 0; i < visible; i += 1) {
        const star = stars[i];
        if (!star) break;
        const twinkle = 0.7 + 0.3 * Math.sin(now / 420 + star.phase);
        const radius = 0.5 + star.depth * 1.1;
        // 速度越快拖尾越长，最高档看起来像跃迁。
        const tail = still ? 0 : speed * width * 0.09 * star.depth;
        context.globalAlpha = (0.35 + 0.6 * star.depth) * twinkle;
        context.strokeStyle = "#fff";
        context.lineCap = "round";
        context.lineWidth = radius * 2;
        context.beginPath();
        context.moveTo(star.x * width - tail, star.y * height);
        context.lineTo(star.x * width + 0.01, star.y * height);
        context.stroke();
      }
    };

    const tick = (now: number) => {
      const seconds = Math.min(MAX_FRAME_SECONDS, (now - previous) / 1000);
      previous = now;
      moveEffortStars(
        stars,
        seconds,
        effortStarSpeed(levelRef.current, now - changedAtRef.current),
      );
      draw(now);
      frame = requestAnimationFrame(tick);
    };

    if (still) {
      // 系统要求减少动态效果：只画静止的星空，换档时重画一次。
      redrawRef.current = () => draw(performance.now() + EFFORT_BOOST_MS);
      draw(EFFORT_BOOST_MS);
      const observer = new ResizeObserver(() => redrawRef.current());
      observer.observe(canvas);
      return () => observer.disconnect();
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}
