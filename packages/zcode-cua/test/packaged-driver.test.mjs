import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadCuaDriverEntry, packagedResourcesPath } from "../packaged-driver.js";

const missing = () => Promise.reject(new Error("Cannot find package"));

test("an installed app uses the engine that ships with the agent", async () => {
  // 安装路径里有空格和括号是常态。
  const root = await mkdtemp(join(tmpdir(), "DeepCode Studio (1) "));
  try {
    const dist = join(
      root,
      "glm/packages/node-repl-host/dist/mcp/node_modules/@trycua/cua-driver/dist",
    );
    await mkdir(dist, { recursive: true });
    await writeFile(join(dist, "..", "package.json"), '{"type":"module"}');
    await writeFile(join(dist, "electron.js"), "export const requestMacOSPermissions = () => 1;");
    const options = { resourcesPath: root };
    const entry = await loadCuaDriverEntry(missing, "electron", options);
    assert.equal(entry.requestMacOSPermissions(), 1);
    assert.equal(await loadCuaDriverEntry(missing, "index", options), undefined);
    const own = { own: true };
    assert.equal(await loadCuaDriverEntry(async () => own, "electron", options), own);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("helper processes find the resources of the app that contains them", () => {
  const app = "/Applications/DeepCode Studio.app/Contents";
  const find = (execPath) => packagedResourcesPath({ resourcesPath: "", execPath });
  assert.equal(
    find(`${app}/Frameworks/DeepCode Studio Helper.app/Contents/MacOS/DeepCode Studio Helper`),
    `${app}/Resources`,
  );
  assert.equal(find(`${app}/MacOS/DeepCode Studio`), `${app}/Resources`);
  assert.equal(find("/usr/bin/node"), undefined);
});
