/** Models added on the website after a build must work in the agent (docs/specs/account-models.md). */
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EmptyAccountProviderConfigSource, ProviderRegistryService } from "@zcode/provider";
import { NodeProviderRegistryRuntime } from "@zcode/provider-node";

const PROVIDER = "account:deepcode";
const ADDED = "a-model-added-later";
let runtime: NodeProviderRegistryRuntime;

beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), "agent-models-"));
  runtime = new NodeProviderRegistryRuntime({
    zcodeBuiltinFilePath: resolve(__dirname, "../../../../config/provider/deepcode-builtin.json"),
    personalFilePath: join(root, "provider_config.json"),
    personalPollingIntervalMs: false,
    watch: false,
  });
  await runtime.start();
});
afterAll(() => runtime.dispose());

describe("agent models of a DeepCode account", () => {
  it("runs a model it was not shipped with, without listing it", () => {
    const registry = runtime.registryService;
    const levels = registry.getModel(PROVIDER, ADDED)?.config.optionSpecs.reasoningLevel;
    expect(levels?.values.length).toBeGreaterThan(0);
    const selection = {
      providerId: PROVIDER,
      modelId: ADDED,
      options: { reasoningLevel: levels!.values[0]! },
    };
    expect(registry.validateSelection(selection)).toEqual({ ok: true });
    expect(registry.getProvider(PROVIDER)?.models.some((m) => m.modelId === ADDED)).toBe(false);
  });

  it("still refuses unusable names", () => {
    expect(runtime.registryService.getModel(PROVIDER, "")).toBeUndefined();
    expect(runtime.registryService.getModel(PROVIDER, "x".repeat(129))).toBeUndefined();
  });

  it("stays strict in the host, where the gateway's list is the truth", async () => {
    const host = new ProviderRegistryService({
      configSource: runtime.configService,
      accountSource: new EmptyAccountProviderConfigSource(runtime.configService),
    });
    await host.start();
    expect(host.getProvider(PROVIDER)).toBeDefined();
    expect(host.getModel(PROVIDER, ADDED)).toBeUndefined();
    host.dispose();
  });
});
