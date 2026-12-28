/**
 * DeepCode 模型在选择器中的展示（owner 要求 2026-11-16）：
 * - 公开模型只显示 DeepCode 名称，不显示上游模型（owner 2026-12-02）；
 * - 当前计划不含的模型也列出但锁定，标注所需计划，点击打开订阅页；
 * - 大厂高端模型（Anthropic、OpenAI、Google、xAI）只作“按需开通”的占位，不可选。
 * 可用性仍由网关按计划下发（宿主 registry），这里只决定展示；计划与网关
 * packages/db/src/catalog.ts 的 SYNTHETIC_PLAN_LAYOUT 保持一致。
 */
export type DeepCodePlanTier = "free" | "starter" | "pro" | "team";

export interface DeepCodeModelInfo {
  id: string;
  name: string;
  /** The upstream model behind the DeepCode name. */
  detail: string;
  /** Lowest plan that includes the model. */
  plan: DeepCodePlanTier;
  /** Owner-only Synthetic models: non-owners must not even see a locked row. */
  ownerOnly?: boolean;
}

/**
 * Cheapest → strongest, the order users see.
 *
 * Public plans show only the three DeepCode names (owner decision 2026-12-02). The
 * upstream Go models and the Synthetic branded models are the owner's private plan
 * and are hidden entirely from every other account.
 */
export const DEEPCODE_MODELS: readonly DeepCodeModelInfo[] = [
  // Public plans (owner decision 2026-12-02): three DeepCode names on every plan; the
  // upstream model is never shown. The plan's DeepSeek name comes first: it is the default.
  // One DeepSeek model, a stronger name on each plan (owner 2026-12-02); each account
  // sees only its plan's name, which is its default.
  { id: "deepcode-ultra", name: "DeepCode Ultra", detail: "Flagship · maximum reasoning", plan: "team" },
  { id: "deepcode-max", name: "DeepCode Max", detail: "Deep reasoning for complex work", plan: "pro" },
  { id: "deepcode-plus", name: "DeepCode Plus", detail: "Sharper reasoning for daily coding", plan: "starter" },
  // In no public plan since the free trial ended (2026-12-28); old chats still show its name.
  { id: "deepcode-flow", name: "DeepCode Flow", detail: "Smart, fast everyday agent", plan: "starter" },
  // Free slots: the gateway fills them with OpenCode Go's current free models and sends
  // the description (strength) of each; empty slots are not listed.
  { id: "deepcode-swift", name: "DeepCode Swift", detail: "Free", plan: "free" },
  { id: "deepcode-spark", name: "DeepCode Spark", detail: "Free", plan: "free" },
  { id: "deepcode-nova", name: "DeepCode Nova", detail: "Free", plan: "free" },
  { id: "deepcode-pulse", name: "DeepCode Pulse", detail: "Free", plan: "free" },
  // Everything below is the owner's private plan only (Go list + Synthetic).
  // Free (OpenCode Go).
  { id: "hy4-flash-free", name: "Hy4 Flash Free", detail: "Free · no credits", plan: "free", ownerOnly: true },
  { id: "deepseek-v4.1-flash", name: "DeepSeek Flash", detail: "DeepSeek V4.1 Flash", plan: "free", ownerOnly: true },
  // New Go model added by the admin catalog sync (available from Starter).
  { id: "hungerg-free", name: "HungerG Free", detail: "Stealth reasoning model", plan: "starter", ownerOnly: true },
  // Starter (Go economy).
  { id: "glm-5.3-flash", name: "GLM-5.3-Flash", detail: "Zhipu GLM 5.3 Flash", plan: "starter", ownerOnly: true },
  { id: "longcat-2.5", name: "LongCat-2.5", detail: "LongCat 2.5", plan: "starter", ownerOnly: true },
  { id: "mimo-v2.6-flash", name: "MiMo-V2.6-Flash", detail: "Xiaomi MiMo V2.6 Flash", plan: "starter", ownerOnly: true },
  { id: "minimax-m3", name: "MiniMax-M3", detail: "MiniMax M3", plan: "starter", ownerOnly: true },
  { id: "qwen3.7-plus", name: "Qwen3.7 Plus", detail: "Qwen 3.7 Plus", plan: "starter", ownerOnly: true },
  { id: "hy4", name: "Hy4", detail: "Tencent Hy4", plan: "starter", ownerOnly: true },
  { id: "hy3", name: "Hy3", detail: "Tencent Hy3", plan: "starter", ownerOnly: true },
  { id: "kimi-k2.7-code", name: "Kimi K2.7 Code", detail: "Moonshot Kimi K2.7 Code", plan: "starter", ownerOnly: true },
  // Pro (Go mid).
  { id: "qwen3.8-flash", name: "Qwen3.8 Flash", detail: "Qwen 3.8 Flash", plan: "pro", ownerOnly: true },
  { id: "hy4-preview", name: "Hy4 preview", detail: "Tencent Hy4 preview", plan: "pro", ownerOnly: true },
  { id: "gemini-4-argon", name: "Gemini 4 Argon", detail: "Google Gemini 4 Argon", plan: "pro", ownerOnly: true },
  { id: "minimax-m3.1-flash", name: "MiniMax M3.1 Flash", detail: "MiniMax M3.1 Flash", plan: "pro", ownerOnly: true },
  // Team (Go premium).
  { id: "glm-5.3", name: "GLM-5.3", detail: "Zhipu GLM 5.3", plan: "team", ownerOnly: true },
  { id: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", detail: "Moonshot Kimi K3.1 Pro", plan: "team", ownerOnly: true },
  { id: "kimi-k3", name: "Kimi K3", detail: "Moonshot Kimi K3", plan: "team", ownerOnly: true },
  { id: "step-5-preview", name: "Step 5 Preview", detail: "StepFun Step 5 Preview", plan: "team", ownerOnly: true },
  { id: "mimo-v2.6-pro", name: "MiMo-V2.6-Pro", detail: "Xiaomi MiMo V2.6 Pro", plan: "team", ownerOnly: true },
  { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", detail: "DeepSeek V4 Pro", plan: "team", ownerOnly: true },
  { id: "gpt-6-luna", name: "GPT-6 Luna", detail: "OpenAI GPT-6 Luna", plan: "team", ownerOnly: true },
  { id: "gpt-5.6-luna", name: "GPT-5.6 Luna", detail: "OpenAI GPT-5.6 Luna", plan: "team", ownerOnly: true },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", detail: "Anthropic Claude Haiku 5.5", plan: "team", ownerOnly: true },
  { id: "grok-4.7", name: "Grok 4.7", detail: "xAI Grok 4.7", plan: "team", ownerOnly: true },
  { id: "qwen4-max", name: "Qwen4 Max", detail: "Qwen 4 Max", plan: "team", ownerOnly: true },
  { id: "qwen3.8-max", name: "Qwen3.8 Max", detail: "Qwen 3.8 Max", plan: "team", ownerOnly: true },
  // Owner-only Synthetic models (private plan).
  { id: "deepcode-default", name: "DeepCode Default", detail: "DeepSeek V4.1 Flash", plan: "team", ownerOnly: true },
  { id: "deepcode-lite", name: "DeepCode Lite", detail: "GLM 4.7 Flash", plan: "team", ownerOnly: true },
  { id: "deepcode-general", name: "DeepCode General", detail: "GPT-OSS 120B", plan: "team", ownerOnly: true },
  { id: "deepcode-fast-agent", name: "DeepCode Fast Agent", detail: "GLM 5.3 Flash", plan: "team", ownerOnly: true },
  { id: "deepcode-mid", name: "DeepCode Mid", detail: "Qwen 3.8 27B", plan: "team", ownerOnly: true },
  { id: "deepcode-coder-pro", name: "DeepCode Coder Pro", detail: "GLM 5.3", plan: "team", ownerOnly: true },
  { id: "deepcode-architect", name: "DeepCode Architect", detail: "Kimi K3.1 Pro", plan: "team", ownerOnly: true },
];

/** Frontier models shown as "on request" only (names, never selectable). */
export const DEEPCODE_PREMIUM_PLACEHOLDERS: readonly { id: string; name: string; detail: string }[] = [
  { id: "anthropic", name: "Claude Opus · Sonnet", detail: "Anthropic" },
  { id: "openai", name: "GPT", detail: "OpenAI" },
  { id: "google", name: "Gemini Pro", detail: "Google" },
  { id: "xai", name: "Grok", detail: "xAI" },
];

/** Value prefix of locked menu entries; the toolbar opens the plans page for these. */
export const DEEPCODE_LOCKED_VALUE_PREFIX = "deepcode-locked:";

export function isDeepCodeProviderId(providerId: string): boolean {
  return providerId === "account:deepcode" || providerId.startsWith("account:deepcode:");
}

/**
 * Names and one-line descriptions sent by the gateway (subscription status `models`,
 * 2026-12-02). The free slots change model as OpenCode rotates its free models, so the
 * server's description wins over the built-in one; the order is the server's strength
 * order.
 */
export interface DeepCodeServerModel {
  id: string;
  name: string;
  description: string | null;
  free: boolean;
}
let serverModels: readonly DeepCodeServerModel[] = [];

export function setDeepCodeServerModels(models: readonly DeepCodeServerModel[] | undefined): void {
  serverModels = models ?? [];
}

export function deepCodeModelInfo(modelId: string): DeepCodeModelInfo | undefined {
  const base = DEEPCODE_MODELS.find((m) => m.id === modelId);
  const server = serverModels.find((m) => m.id === modelId);
  if (!server) return base;
  return {
    id: modelId,
    plan: base?.plan ?? "free",
    ...(base?.ownerOnly ? { ownerOnly: true } : {}),
    name: server.name,
    detail: server.description ?? base?.detail ?? "",
  };
}

/** Costs credits, as told by the server; unknown models are not called paid. */
export function isPaidDeepCodeModel(modelId: string): boolean {
  return serverModels.some((m) => m.id === modelId && !m.free);
}

/** Menu position: the server's order when it sent one, else the built-in order. */
export function deepCodeModelRank(modelId: string): number {
  const s = serverModels.findIndex((m) => m.id === modelId);
  if (s >= 0) return s;
  const i = DEEPCODE_MODELS.findIndex((m) => m.id === modelId);
  return 1_000 + (i < 0 ? DEEPCODE_MODELS.length : i);
}

export function isDeepCodeLockedValue(value: string): boolean {
  return value.startsWith(DEEPCODE_LOCKED_VALUE_PREFIX);
}
