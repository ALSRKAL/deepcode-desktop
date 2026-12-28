import { describe, expect, it } from "vitest";
import { ZCODE_AGENT_PROVIDER } from "@zcode/shared";
import type { ModelSelectionView } from "@zcode/services";
import { buildRegistryModelSelectGroups } from "./modelSelectionGroups.js";
import { firstFreeModel } from "@/subscription/PaidModelsNotice.js";
import { setDeepCodeServerModels } from "./deepcodeModels.js";

function view(models: string[]): ModelSelectionView {
  return {
    providers: [
      {
        providerId: "account:deepcode",
        providerName: "DeepCode Studio",
        config: { api: { type: "openai-chat-completions", baseUrl: "https://x/v1" }, access: { type: "deepcode-account" } },
        models: models.map((modelId) => ({ modelId, config: { properties: { inputFormat: { supportsImage: false } } } })),
      },
    ],
  } as unknown as ModelSelectionView;
}

const labels = {
  deepcode: {
    planBadge: (tier: string) => tier.toUpperCase(),
    lockedMessage: (tier: string) => `needs ${tier}`,
    premiumGroupLabel: "Premium",
    onRequestBadge: "On request",
    onRequestMessage: "ask us",
  },
};

describe("DeepCode model menu", () => {
  it("shows the DeepCode name with the real model, cheapest first", () => {
    const [group] = buildRegistryModelSelectGroups(ZCODE_AGENT_PROVIDER, view(["deepcode-fast-agent", "deepcode-default"]), labels);
    const available = group!.items.filter((i) => !i.lockedBadge);
    expect(available.map((i) => [i.name, i.detail])).toEqual([
      ["DeepCode Default", "DeepSeek V4.1 Flash"],
      ["DeepCode Fast Agent", "GLM 5.3 Flash"],
    ]);
  });

  it("an account sees its plan's DeepSeek name first, then the free models, never an upstream name", () => {
    const [group] = buildRegistryModelSelectGroups(
      ZCODE_AGENT_PROVIDER,
      view(["deepcode-spark", "deepcode-swift", "deepcode-max"]),
      labels,
    );
    expect(group!.items.map((i) => i.name)).toEqual(["DeepCode Max", "DeepCode Swift", "DeepCode Spark"]);
    expect(group!.items.some((i) => i.lockedBadge)).toBe(false);
    for (const i of group!.items) expect(`${i.name} ${i.detail}`).not.toMatch(/deepseek|hy4|hunger|glm|kimi|qwen/i);
  });

  it("uses the server's names, strength descriptions and order for the free slots", () => {
    setDeepCodeServerModels([
      { id: "deepcode-max", name: "DeepCode Max", description: "Strongest", free: false },
      { id: "deepcode-spark", name: "DeepCode Spark", description: "Free · deep reasoning · 1M context", free: true },
      { id: "deepcode-swift", name: "DeepCode Swift", description: "Free · reasoning · 256K context", free: true },
    ]);
    try {
      const [group] = buildRegistryModelSelectGroups(
        ZCODE_AGENT_PROVIDER,
        view(["deepcode-swift", "deepcode-max", "deepcode-spark"]),
        labels,
      );
      expect(group!.items.map((i) => [i.name, i.detail])).toEqual([
        ["DeepCode Max", "Strongest"],
        ["DeepCode Spark", "Free · deep reasoning · 1M context"],
        ["DeepCode Swift", "Free · reasoning · 256K context"],
      ]);
    } finally {
      setDeepCodeServerModels([]);
    }
  });

  it("without credits, paid models are locked with the reason and free ones stay open", () => {
    setDeepCodeServerModels([
      { id: "deepcode-max", name: "DeepCode Max", description: null, free: false },
      { id: "deepcode-swift", name: "DeepCode Swift", description: null, free: true },
    ]);
    try {
      const models = view(["deepcode-swift", "deepcode-max"]);
      const [group] = buildRegistryModelSelectGroups(ZCODE_AGENT_PROVIDER, models, {
        deepcode: { ...labels.deepcode, paidLocked: { badge: "No credits", message: "Renew" } },
      });
      expect(group!.items.map((i) => [i.name, i.lockedBadge, i.lockedMessage])).toEqual([
        ["DeepCode Max", "No credits", "Renew"],
        ["DeepCode Swift", undefined, undefined],
      ]);
      expect(firstFreeModel(models)).toEqual({ providerId: "account:deepcode", modelId: "deepcode-swift" });
      expect(firstFreeModel(view(["deepcode-max"]))).toBeNull();
    } finally {
      setDeepCodeServerModels([]);
    }
  });

  it("exposes per-model input capabilities and reasoning levels", () => {
    const [group] = buildRegistryModelSelectGroups(
      ZCODE_AGENT_PROVIDER,
      {
        providers: [
          {
            providerId: "account:deepcode",
            providerName: "DeepCode Studio",
            config: {
              api: { type: "openai-chat-completions", baseUrl: "https://x/v1" },
              access: { type: "deepcode-account" },
            },
            models: [
              {
                modelId: "hungerg-free",
                config: {
                  properties: {
                    inputFormat: {
                      supportsImage: true,
                      supportsVideo: true,
                      supportsPdf: false,
                      supportsAudio: false,
                    },
                  },
                  optionSpecs: {
                    reasoningLevel: { values: ["disabled", "enabled"] },
                  },
                },
              },
            ],
          },
        ],
      } as unknown as ModelSelectionView,
      labels,
    );
    const item = group!.items.find((candidate) => candidate.name === "HungerG Free")!;
    expect(item.supportsVisionInput).toBe(true);
    expect(item.supportsVideoInput).toBe(true);
    expect(item.supportsPdfInput).toBeUndefined();
    expect(item.supportsAudioInput).toBeUndefined();
    expect(item.reasoningLevels).toEqual(["disabled", "enabled"]);
  });

  it("shows no premium on-request group", () => {
    const groups = buildRegistryModelSelectGroups(ZCODE_AGENT_PROVIDER, view(["deepcode-max"]), labels);
    expect(groups.some((g) => g.key === "deepcode-premium-on-request")).toBe(false);
    expect(groups.flatMap((g) => g.items).some((i) => i.value.includes("premium:"))).toBe(false);
  });

  it("adds nothing for callers that do not ask, or when signed out", () => {
    expect(buildRegistryModelSelectGroups(ZCODE_AGENT_PROVIDER, view(["deepcode-default"]))[0]!.items).toHaveLength(1);
    expect(buildRegistryModelSelectGroups(ZCODE_AGENT_PROVIDER, view([]), labels).some((g) => g.key === "deepcode-premium-on-request")).toBe(false);
  });
});
