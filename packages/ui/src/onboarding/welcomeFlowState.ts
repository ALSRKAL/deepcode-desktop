import { create } from "zustand";

/**
 * 欢迎流程的纯规则（docs/specs/welcome-flow.md）。
 * 要再向所有用户展示一次（例如发布下一个模型），只改 WELCOME_VERSION。
 */
export const WELCOME_VERSION = "2026-12-model-1214";

export type WelcomeStage = "welcome" | "setup" | "model";

export function shouldShowWelcome(input: {
  enabled: boolean;
  settings: { welcomeSeenVersion?: string | undefined } | null;
}): boolean {
  return (
    input.enabled &&
    input.settings !== null &&
    input.settings.welcomeSeenVersion !== WELCOME_VERSION
  );
}

/** 引导关闭（保存、跳过或 Esc）后落到模型页，保证每个人都能看到最后一屏。 */
export function visibleStage(stage: WelcomeStage, setupOpen: boolean): WelcomeStage {
  return stage === "setup" && !setupOpen ? "model" : stage;
}

/** 同一个模型在各套餐里的名字，强 → 弱。 */
const LAUNCH_MODEL_IDS = [
  "deepcode-ultra",
  "deepcode-max",
  "deepcode-plus",
  "deepcode-flow",
] as const;
/** 免费用户看到的是入门套餐里的名字：它就是升级后得到的那个。 */
const DEFAULT_LAUNCH_MODEL = "DeepCode Plus";

/** 用户看到自己套餐里的名字；套餐不含该模型时给出默认名并标记 included=false。 */
export function launchModelFor(models: readonly { id: string; name: string }[] | undefined): {
  name: string;
  included: boolean;
} {
  for (const id of LAUNCH_MODEL_IDS) {
    const model = models?.find((m) => m.id === id);
    if (model) return { name: model.name, included: true };
  }
  return { name: DEFAULT_LAUNCH_MODEL, included: false };
}

/**
 * SWE-sweep 得分，来自基础模型 1214 版的官方模型卡（2026-12-14）。
 * 只能写模型卡里的数字；同一张表里 Claude Opus 5.5 在其余四项领先，来源说明里必须保留这一点。
 */
export const RIVAL_SCORES: readonly { name: string; score: number }[] = [
  { name: "GPT 6.2 Sol", score: 11.6 },
  { name: "Claude Opus 5.5", score: 10.1 },
  { name: "MiniMax M4", score: 3.9 },
  { name: "Kimi K3.1 Pro", score: 2.9 },
];
export const LAUNCH_SCORE = 13.1;

/** 欢迎流程正在显示。账号锁定对话框挂在它外面，需等它结束后再出现，否则会盖住欢迎页。 */
export const useWelcomeOpen = create<boolean>(() => false);
