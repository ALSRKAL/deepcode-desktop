/**
 * 左右方向键对应的阅读方向：1 向后（LTR 右、RTL 左），-1 向前，其他键为 null。
 * 按元素自身方向判断，保持 ltr 的代码和文档区域不受界面语言影响。
 */
export function readInlineArrowKey(key: string, element: Element): 1 | -1 | null {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
  const forward = getComputedStyle(element).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
  return key === forward ? 1 : -1;
}
