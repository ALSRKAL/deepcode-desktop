interface ScrollMetrics {
  clientWidth: number;
  scrollLeft: number;
  scrollWidth: number;
}

/**
 * 横向滚动区两侧是否还有被遮住的内容（left/right 指屏幕上的左右）。
 * RTL 下 scrollLeft 从 0 向负数走、起点在右侧；为 0 时两种方向无法区分，必须传入方向。
 */
export function readHorizontalScrollEdges(
  { clientWidth, scrollLeft, scrollWidth }: ScrollMetrics,
  isRtl: boolean,
): { left: boolean; right: boolean } {
  const max = Math.max(0, scrollWidth - clientWidth);
  const fromLeft = isRtl ? max + scrollLeft : scrollLeft;
  return { left: fromLeft > 1, right: fromLeft < max - 1 };
}
