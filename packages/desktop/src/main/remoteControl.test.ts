// 应用怎样听站点的：断网、坏答案、隐私、下载期间仍能收到“停用”。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RemoteControlView } from "@zcode/shared";
import { createRemoteControl } from "./remoteControl.js";

let dir: string;
let clock: number;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "remote-"));
  clock = 1_000;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ANSWER = {
  disabled: ["pdf"],
  agentNote: "secret-free note",
  notices: [{ id: "n1", text: { ar: "خبر", en: "News" }, tone: "info", linkPath: "/pricing" }],
  live: null,
  stopped: [],
};

function client(answers: (() => Response | Promise<Response>)[], more = {}) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const sent: RemoteControlView[] = [];
  const control = createRemoteControl({
    origin: "https://site.test",
    baseVersion: "3.16.2-20261228.1",
    dataDir: () => dir,
    liveDir: join(dir, ".deepcode", "live"),
    livePublicKey: "key",
    running: null,
    deviceKey: async () => "sk-dc-test",
    broadcast: (view) => sent.push(view),
    fetchImpl: (async (url: URL, init: RequestInit) => {
      requests.push({ url: String(url), headers: init.headers as Record<string, string> });
      return (answers.shift() ?? (() => Promise.reject(new Error("offline"))))();
    }) as unknown as typeof fetch,
    now: () => clock,
    logger: { info: () => {}, warn: () => {} },
    ...more,
  });
  return { control, requests, sent };
}

it("keeps the last answer when the site is off or answers with something else", async () => {
  const { control, sent } = client([
    () => Response.json(ANSWER),
    () => new Response("<html>", { status: 200 }),
    () => new Response("[]"),
    () => new Response("down", { status: 502 }),
  ]);
  for (let i = 0; i < 5; i += 1) await control.refresh();
  expect(control.view().disabled).toEqual(["pdf"]);
  expect(sent).toHaveLength(1);
  // 重新打开应用而且断网：仍然有效。
  const again = client([]);
  await again.control.start();
  expect(again.control.view().disabled).toEqual(["pdf"]);
  again.control.dispose();
});

it("tells the window neither the agent's text nor download addresses", async () => {
  const { control, sent } = client([() => Response.json(ANSWER)]);
  await control.refresh();
  expect(JSON.stringify(sent)).not.toContain("secret-free");
  const saved = JSON.parse(readFileSync(join(dir, ".deepcode/live/control.json"), "utf8"));
  expect(saved.agentNote).toBe("secret-free note");
});

it("sends only the version and a steady random number", async () => {
  const { control, requests } = client([() => Response.json(ANSWER), () => Response.json(ANSWER)]);
  await control.refresh();
  await control.refresh();
  const queries = requests.map(({ url }) => Object.fromEntries(new URL(url).searchParams));
  expect(Object.keys(queries[0]!).sort()).toEqual(["b", "g", "v"]);
  expect(queries[1]!.b).toBe(queries[0]!.b);
});

it("never sends the device key over plain http", async () => {
  const plain = client([() => Response.json(ANSWER)], { origin: "http://site.test" });
  await plain.control.refresh();
  expect(plain.requests[0]!.headers.authorization).toBeUndefined();
});

it("claims a gift with the device key, and keeps it when the site does not take it", async () => {
  const gift = { id: "g1", text: { ar: "هدية", en: "Gift" }, gift: true };
  const { control, requests } = client([
    () => Response.json({ ...ANSWER, notices: [gift, { ...gift, id: "old", gift: "yes" }] }),
    () => new Response("down", { status: 502 }),
    () => Response.json({ ok: true }),
  ]);
  await control.refresh();
  expect(control.view().notices.map((notice) => notice.gift)).toEqual([true, false]);
  expect(await control.claimGift("g1")).toBe(false);
  expect(control.view().notices).toHaveLength(2);
  expect(await control.claimGift("g1")).toBe(true);
  expect(control.view().notices.map(({ id }) => id)).toEqual(["old"]);
  expect(requests[2]).toMatchObject({
    url: "https://site.test/api/v1/client/gift",
    headers: { authorization: "Bearer sk-dc-test" },
  });
  // 离线：不抛错。
  expect(await control.claimGift("old")).toBe(false);
  const saved = JSON.parse(readFileSync(join(dir, ".deepcode/live/control.json"), "utf8"));
  expect(saved.notices).toHaveLength(1);
});

it("asks again on focus only after two minutes", async () => {
  const { control, requests } = client([() => Response.json(ANSWER), () => Response.json(ANSWER)]);
  await control.refresh();
  clock += 60_000;
  control.onFocus();
  expect(requests).toHaveLength(1);
  clock += 61_000;
  control.onFocus();
  await vi.waitFor(() => expect(requests).toHaveLength(2));
});

it("removes old update folders before it asks for new ones, never later", async () => {
  const folder = (id: string) => join(dir, ".deepcode/live/versions", id);
  mkdirSync(folder("1-old"), { recursive: true });
  const { control, requests } = client([() => Response.json(ANSWER)]);
  await control.start();
  expect(existsSync(folder("1-old"))).toBe(false);
  expect(requests).toHaveLength(0);
  mkdirSync(folder("2-being-installed"), { recursive: true });
  control.ready();
  await control.refresh();
  expect(existsSync(folder("2-being-installed"))).toBe(true);
  control.dispose();
});

it("still hears the site while a download is running", async () => {
  const live = {
    id: "2-b",
    sequence: 2,
    manifestUrl: "https://dl.test/m",
    signatureUrl: "https://dl.test/s",
    archiveUrl: "https://dl.test/a",
  };
  const { control } = client([
    () => Response.json({ ...ANSWER, live }),
    () => new Promise<Response>(() => {}),
    () => Response.json({ ...ANSWER, disabled: ["browser-use"], stopped: ["2-b"] }),
  ]);
  await control.refresh();
  await control.refresh();
  expect(control.view().disabled).toEqual(["browser-use"]);
});
