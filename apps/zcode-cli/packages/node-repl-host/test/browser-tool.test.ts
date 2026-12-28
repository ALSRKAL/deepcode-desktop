import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { resolveBrowserToolUrl } from "../src/browser-tool-url.js";
import { runBrowserToolAction } from "../src/browser-tool.js";
import { ProjectFileSites } from "../src/project-file-site.js";

let root = "";
let project = "";
const sites = new ProjectFileSites();

before(async () => {
  root = await mkdtemp(join(tmpdir(), "deepcode-browser-tool-"));
  project = join(root, "My Shop");
  await mkdir(join(project, "pages"), { recursive: true });
  await mkdir(join(project, ".git"));
  await writeFile(join(project, "index.html"), "<h1>home</h1>");
  await writeFile(join(project, "pages", "about.html"), "<h1>about</h1>");
  await writeFile(join(project, "pages", "style.css"), "body{}");
  await writeFile(join(project, ".env"), "SECRET=1");
  await writeFile(join(project, ".git", "x.html"), "hidden");
  await writeFile(join(project, "server.ts"), "source");
  await writeFile(join(root, "outside.html"), "outside");
  await symlink(join(root, "outside.html"), join(project, "link.html"));
});

after(async () => {
  sites.dispose();
  await rm(root, { recursive: true, force: true });
});

const resolveUrl = (raw: string | undefined, extra: object = {}) =>
  resolveBrowserToolUrl({
    raw,
    workspacePath: project,
    remote: false,
    sites,
    signal: new AbortController().signal,
    localServerWaitMs: 0,
    ...extra,
  });

function request(url: string, path: string, host?: string): Promise<{ status: number; body: string }> {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    get(
      { host: "127.0.0.1", port: target.port, path, headers: { host: host ?? target.host } },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    ).on("error", reject);
  });
}

describe("opening project files", () => {
  it("serves the page and the files next to it", async () => {
    const url = await resolveUrl("pages/about.html");
    assert.match(url, /^http:\/\/my-shop-[0-9a-f]{16}\.localhost:\d+\/pages\/about\.html$/u);
    assert.deepEqual(await request(url, "/pages/about.html"), {
      status: 200,
      body: "<h1>about</h1>",
    });
    assert.equal((await request(url, "/style.css")).status, 200);
    assert.equal((await request(url, "/")).body, "<h1>home</h1>");
  });

  it("does not serve secrets, source code or files outside the project", async () => {
    const url = await resolveUrl("index.html");
    for (const path of [
      "/.env",
      "/.git/x.html",
      "/server.ts",
      "/link.html",
      "/../outside.html",
      "/%2e%2e/outside.html",
    ]) {
      assert.equal((await request(url, path)).status, 404, path);
    }
  });

  it("answers only to its own random name", async () => {
    const url = await resolveUrl("index.html");
    const port = new URL(url).port;
    for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `evil.example:${port}`]) {
      assert.equal((await request(url, "/index.html", host)).status, 403, host);
    }
  });

  it("explains files it cannot open", async () => {
    await assert.rejects(resolveUrl("missing.html"), /no file at missing\.html/u);
    await assert.rejects(resolveUrl("link.html"), /outside the project/u);
    await assert.rejects(resolveUrl("index.html", { remote: true }), /remote project/u);
  });
});

describe("opening addresses", () => {
  it("needs an address the browser can open", async () => {
    await assert.rejects(resolveUrl(undefined), /needs a url/u);
    await assert.rejects(resolveUrl("javascript:alert(1)"), /not something the browser can open/u);
  });

  it("says that the dev server is not running instead of showing an error page", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    assert.equal(await resolveUrl(`localhost:${port}`), `http://localhost:${port}/`);
    await new Promise((resolve) => server.close(resolve));
    await assert.rejects(resolveUrl(`localhost:${port}`), /Nothing is running at/u);
  });

  it("waits for a dev server that is still starting", async () => {
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address() as { port: number };
    await new Promise((resolve) => probe.close(resolve));
    const server = createServer();
    const timer = setTimeout(() => server.listen(port, "127.0.0.1"), 400);
    try {
      assert.equal(
        await resolveUrl(`http://127.0.0.1:${port}/`, { localServerWaitMs: 5_000 }),
        `http://127.0.0.1:${port}/`,
      );
    } finally {
      clearTimeout(timer);
      server.close();
    }
  });
});

describe("opening a page that breaks while loading", () => {
  const url = "http://localhost:3000/";
  /** 只模拟 open 用到的命令；`loads` 决定每次导航的结局。 */
  function browser(loads: Array<"ok" | "blank" | "cancelled" | "refused" | "slow">, shots: Array<"ok" | "slow"> = []) {
    const calls: string[] = [];
    const tabs = new Map<string, string>();
    const summary = (tabId: string) => ({
      tabId,
      url: tabs.get(tabId) ?? "",
      title: "",
      active: true,
      viewport: { width: 1280, height: 720 },
    });
    const bridge = {
      list: async () => [{ id: "iab", generation: 1, type: "iab", name: "in-app" }],
      execute: async (_id: string, _generation: number, command: Record<string, unknown>) => {
        const method = String(command.method);
        const tabId = String(command.tabId ?? [...tabs.keys()].at(-1));
        const done = { ok: true, elapsedMs: 1 };
        if (method === "list") return { ...done, tabs: [...tabs.keys()].map(summary) };
        if (method === "newTab") {
          calls.push("newTab");
          const created = `tab-${calls.length}`;
          tabs.set(created, "about:blank");
          return { ...done, tab: summary(created) };
        }
        if (method === "close") {
          calls.push("close");
          tabs.delete(tabId);
          return done;
        }
        if (method === "navigate") {
          calls.push("navigate");
          const result = loads.shift() ?? "ok";
          if (result === "ok" || result === "slow") tabs.set(tabId, url);
          if (result === "ok" || result === "blank") return done;
          const message =
            result === "cancelled"
              ? "browser request cancelled"
              : result === "slow"
                ? "Navigation timed out after 10000ms"
                : "ERR_CONNECTION_REFUSED (-102) loading";
          return { ok: false, elapsedMs: 1, error: { code: "execution_error", message } };
        }
        if (method === "getState") {
          return { ...done, state: { url: tabs.get(tabId), title: "", loading: false } };
        }
        if (method === "screenshot") {
          if (shots.shift() === "ok") return { ...done, image: { base64: "iVBORw0KGgo=", mimeType: "image/png" } };
          const message = "browser screenshot surface preparation timed out after 3000ms";
          return { ok: false, elapsedMs: 1, error: { code: "execution_error", message } };
        }
        if (method === "getDialog") return { ...done, dialog: null };
        return { ok: false, elapsedMs: 1, error: { code: "execution_error", message: method } };
      },
    };
    return { bridge: bridge as unknown as Parameters<typeof runBrowserToolAction>[1], calls, shots };
  }
  const open = (bridge: Parameters<typeof runBrowserToolAction>[1]) =>
    runBrowserToolAction({ action: "open", title: "open", url }, bridge);

  for (const broken of ["blank", "cancelled"] as const) {
    it(`opens it again in a new tab (${broken})`, async () => {
      const { bridge, calls } = browser([broken, "ok"]);
      const result = await open(bridge);
      assert.match(result.text, /^Opened the page\.\nAddress: http:\/\/localhost:3000\//u);
      assert.deepEqual(calls, ["newTab", "navigate", "close", "newTab", "navigate"]);
    });
  }

  it("waits for a slow page instead of reporting a failure", async () => {
    const { bridge, calls } = browser(["slow"]);
    assert.match((await open(bridge)).text, /^Opened the page\.\nAddress: http:/u);
    assert.deepEqual(calls, ["newTab", "navigate"]);
  });

  it("takes the picture again when the first frame was not ready", async () => {
    const { bridge, shots } = browser(["ok"], ["slow", "ok"]);
    await open(bridge);
    const result = await runBrowserToolAction({ action: "screenshot", title: "look" }, bridge);
    assert.ok(result.image);
    assert.equal(shots.length, 0);
  });

  it("never reports a blank page as opened", async () => {
    const { bridge } = browser(["blank", "blank"]);
    await assert.rejects(open(bridge), /stayed blank/u);
  });

  it("reports a real network error at once", async () => {
    const { bridge, calls } = browser(["refused"]);
    await assert.rejects(open(bridge), /ERR_CONNECTION_REFUSED/u);
    assert.deepEqual(calls, ["newTab", "navigate"]);
  });
});
