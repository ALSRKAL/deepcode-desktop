import { describe, expect, it } from "vitest";
import { loadDeepCodeModelNames } from "./deepcodeModelNames.js";

const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe("phone page model names", () => {
  it("takes the server's names and drops malformed rows", async () => {
    const models = await loadDeepCodeModelNames(
      answer({ models: [{ id: "deepcode-max", name: "DeepCode Titan", description: "Deep work", free: false }, { id: 3 }, null] }),
    );
    expect(models).toEqual([{ id: "deepcode-max", name: "DeepCode Titan", description: "Deep work", free: false }]);
  });

  it("keeps the built-in names when the server cannot answer", async () => {
    expect(await loadDeepCodeModelNames(answer({}, 500))).toEqual([]);
    expect(await loadDeepCodeModelNames(answer({ models: "x" }))).toEqual([]);
    expect(await loadDeepCodeModelNames((async () => Promise.reject(new Error("offline"))) as typeof fetch)).toEqual([]);
  });
});
