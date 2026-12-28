import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { assertMacLanguageFolders } from "./mac-language-folders.mjs";

const directory = mkdtempSync(join(tmpdir(), "deepcode-lproj-"));
afterEach(() => rmSync(directory, { recursive: true, force: true }));

it("refuses a macOS package that lost one of its languages", () => {
  mkdirSync(join(directory, "ar.lproj"), { recursive: true });
  expect(() => assertMacLanguageFolders(directory)).toThrow(/for: en /);
  mkdirSync(join(directory, "en.lproj"));
  expect(() => assertMacLanguageFolders(directory)).not.toThrow();
});
