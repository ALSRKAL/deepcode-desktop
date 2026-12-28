// 只有登录且安装包带公钥时才去同步；同步失败不能影响应用。
import { expect, it, vi } from "vitest";
import { DEEPCODE_DEVICE_CREDENTIAL_KEY } from "@zcode/deepcode";
import { DEEPCODE_SESSION_CREDENTIAL_KEY } from "./deepcodeAccount.js";
import { syncManagedContent } from "./managedContent.js";

const SESSION = JSON.stringify({ gatewayBaseUrl: "https://gateway.test" });
function run(stored: Record<string, string>, publicKey = "key") {
  const fetchImpl = vi.fn(async () => {
    throw new Error("offline");
  });
  const done = syncManagedContent({
    credentials: { load: async (key: string) => stored[key] ?? null },
    webOrigin: "https://site.test/ar",
    dataDir: () => "/nonexistent",
    publicKey,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    logger: { info: () => {}, warn: () => {} },
  });
  return done.then(() => fetchImpl.mock.calls as unknown as [string | URL][]);
}

it("asks the user's own gateway, and only for a signed-in user", async () => {
  const keyed = {
    [DEEPCODE_DEVICE_CREDENTIAL_KEY]: "sk-dc-1",
    [DEEPCODE_SESSION_CREDENTIAL_KEY]: SESSION,
  };
  const calls = await run(keyed);
  expect(String(calls[0]?.[0])).toMatch(/^https:\/\/gateway\.test\//);
  expect(await run({})).toHaveLength(0);
  expect(await run(keyed, "")).toHaveLength(0);
});
