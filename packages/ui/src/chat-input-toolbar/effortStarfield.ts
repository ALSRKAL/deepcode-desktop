/**
 * 思考强度滑块里的星空。只算位置，不碰 DOM，便于测试；绘制在 EffortSlider 的 canvas 里。
 */
export interface EffortStar {
  /** 0..1，占轨道宽度的比例。 */
  x: number;
  /** 0..1，占轨道高度的比例。 */
  y: number;
  /** 0..1，越大越近：更亮、更大、移动更快。 */
  depth: number;
  /** 闪烁相位，避免所有星星一起明暗。 */
  phase: number;
}

const STAR_COUNT = 46;
/** 最低档几乎静止，最高档像跃迁；单位是每秒走过的轨道比例。 */
const SLOWEST = 0.012;
const FASTEST = 0.2;
/** 切换档位后短暂加速，让用户感到「推了一把」。 */
export const EFFORT_BOOST_MS = 650;
const BOOST = 3.2;

export function createEffortStars(random: () => number = Math.random): EffortStar[] {
  return Array.from({ length: STAR_COUNT }, () => ({
    x: random(),
    y: 0.08 + random() * 0.84,
    depth: random(),
    phase: random() * Math.PI * 2,
  }));
}

/** 低档只露出一部分星星，档位越高越密。 */
export function visibleStarCount(level: number): number {
  return Math.round(STAR_COUNT * (0.35 + 0.65 * clamp(level)));
}

export function effortStarSpeed(level: number, sinceChangeMs = Number.POSITIVE_INFINITY): number {
  const eased = clamp(level) ** 2;
  const rest = Math.max(0, 1 - sinceChangeMs / EFFORT_BOOST_MS);
  return (SLOWEST + (FASTEST - SLOWEST) * eased) * (1 + BOOST * rest);
}

/** 向右漂移，出界后从左侧回来。就地更新，每帧不分配内存。 */
export function moveEffortStars(stars: readonly EffortStar[], seconds: number, speed: number) {
  for (const star of stars) {
    star.x = (star.x + seconds * speed * (0.35 + star.depth)) % 1;
  }
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}
