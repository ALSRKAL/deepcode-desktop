import { create } from "zustand";
import { WELCOME_VERSION } from "@/onboarding/welcomeFlowState.js";

/** 更新后介绍的版本（docs/specs/whats-new.md）。换掉下面的页面时一起改，用户才会再看到一次。 */
export const WHATS_NEW_VERSION = "2026-12-agent-tools";

export const WHATS_NEW_SLIDES = ["browser", "computer", "files", "voice", "effort"] as const;
export type WhatsNewSlide = (typeof WHATS_NEW_SLIDES)[number];

/** 每页停留时间：够看完一遍动画再读一句话。 */
export const SLIDE_MS = 6_500;

export function shouldShowWhatsNew(input: {
  enabled: boolean;
  settings: { welcomeSeenVersion?: string; whatsNewSeenVersion?: string } | null;
}): boolean {
  return (
    input.enabled &&
    input.settings !== null &&
    // 欢迎流程还没看完的人是新用户或跳了很多版本，由欢迎流程负责。
    input.settings.welcomeSeenVersion === WELCOME_VERSION &&
    input.settings.whatsNewSeenVersion !== WHATS_NEW_VERSION
  );
}

/** 正在显示更新介绍；账号锁定对话框等它结束。 */
export const useWhatsNewOpen = create<boolean>(() => false);
