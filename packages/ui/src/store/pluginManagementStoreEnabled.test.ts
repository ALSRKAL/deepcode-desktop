import type { IPluginManagementService } from "@zcode/services";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPluginManagementStore } from "@/store/pluginManagementStore.js";
import { useZCodeSessionStore } from "@/store/zcodeSessionStore.js";

const ID = "computer-use@zcode-plugins-official";
const invalidate = vi.spyOn(useZCodeSessionStore.getState(), "invalidateDraftRuntime");
afterEach(() => invalidate.mockClear());

function open(setPluginEnabled: () => Promise<unknown>) {
  const service = {
    setPluginEnabled,
    listPlugins: async () => ({ plugins: [], diagnostics: [] }),
  } as unknown as IPluginManagementService;
  const store = createPluginManagementStore();
  store.setState({ workspacePath: "/work/shop" });
  return store.getState().setEnabled(ID, true, service);
}

describe("switching a plugin", () => {
  it("rebuilds the prepared chat so the next task has the plugin's tools", async () => {
    await open(async () => ({ plugin: { id: ID }, enabled: true }));
    expect(invalidate).toHaveBeenCalledWith("/work/shop", undefined);
  });

  it("keeps the prepared chat when the switch failed", async () => {
    await open(async () => Promise.reject(new Error("offline")));
    expect(invalidate).not.toHaveBeenCalled();
  });
});
