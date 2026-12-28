import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

// keepNames 会让 executeInMainWorld 送进网页的函数引用网页里不存在的 helper，
// 发布版内置浏览器的每个页面都会因此抛 ReferenceError。
test("the preload bundle does not inject name helpers into web pages", async () => {
  const config = await readFile(new URL("../tsup.config.ts", import.meta.url), "utf8");
  const preload = config.slice(config.indexOf('name: "preload"'));
  const shared = preload.indexOf("...desktopTsupBundleSecurityOptions");
  const override = preload.indexOf("keepNames: false");
  expect(shared).toBeGreaterThan(-1);
  // 必须写在公共选项之后才会生效。
  expect(override).toBeGreaterThan(shared);
});
