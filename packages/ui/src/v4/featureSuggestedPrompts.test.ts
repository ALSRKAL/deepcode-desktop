import { describe, expect, it } from "vitest";
import { resolveDraftSuggestedPromptText } from "@/v4/draftSuggestedPromptItems.js";
import { getRecommendedPromptPool } from "@/v4/featureSuggestedPrompts.js";

const items = [...getRecommendedPromptPool(true), ...getRecommendedPromptPool(false)];
const plugins = (text: string) => [...text.matchAll(/plugin:\/\/([\w-]+)@/gu)].map((m) => m[1]);

describe("suggested prompts", () => {
  it("are in Arabic for the Arabic interface and keep the same add-ons", () => {
    expect(items.length).toBeGreaterThan(15);
    for (const item of items) {
      const label = resolveDraftSuggestedPromptText(item.label, "ar");
      const prompt = resolveDraftSuggestedPromptText(item.prompt, "ar");
      expect(label, item.id).toMatch(/[\u0600-\u06ff]/u);
      expect(prompt, item.id).toMatch(/[\u0600-\u06ff]/u);
      expect(plugins(prompt), item.id).toEqual(plugins(item.prompt.en ?? ""));
    }
    expect(resolveDraftSuggestedPromptText(items[0]!.label, "en-US")).toMatch(
      /^[\u0000-\u007f’]+$/u,
    );
  });

  it("never need an add-on this product does not have", () => {
    const text = JSON.stringify(items);
    expect(text).not.toMatch(/lark-cli|hexin|tianyancha|plugin:\/\/wind@/u);
  });
});
