import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ZCODE_USER_DATA_DIR_NAME } from "@zcode/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyMacTextDirectionBootstrap,
  areMacNativeWindowsRtl,
} from "./desktopMacTextDirectionBootstrap.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function start(input: { saved?: string; system: string; platform?: NodeJS.Platform }) {
  const homePath = mkdtempSync(join(tmpdir(), "deepcode-direction-"));
  homes.push(homePath);
  if (input.saved !== undefined) {
    const dir = join(homePath, ZCODE_USER_DATA_DIR_NAME, "v2");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "setting.json"), input.saved);
  }
  const appendSwitch = vi.fn();
  applyMacTextDirectionBootstrap(
    { commandLine: { appendSwitch }, getPreferredSystemLanguages: () => [input.system] },
    { homePath, platform: input.platform ?? "darwin" },
  );
  return appendSwitch;
}

describe("macOS window direction at startup", () => {
  it("follows the language chosen in the app, not the system language", () => {
    expect(start({ saved: '{"locale":"en-US"}', system: "ar-SA" })).toHaveBeenCalledWith(
      "force-ui-direction",
      "ltr",
    );
    expect(areMacNativeWindowsRtl()).toBe(false);
    expect(start({ saved: '{"locale":"ar"}', system: "en-SA" })).toHaveBeenCalledWith(
      "force-ui-direction",
      "rtl",
    );
    expect(areMacNativeWindowsRtl()).toBe(true);
  });

  it("uses the system language on first run or with unreadable settings", () => {
    expect(start({ system: "ar-SA" })).toHaveBeenCalledWith("force-ui-direction", "rtl");
    expect(start({ saved: "{broken", system: "en-SA" })).toHaveBeenCalledWith(
      "force-ui-direction",
      "ltr",
    );
  });

  it("changes nothing on Windows and Linux", () => {
    expect(start({ system: "ar-SA", platform: "win32" })).not.toHaveBeenCalled();
    expect(start({ system: "ar-SA", platform: "linux" })).not.toHaveBeenCalled();
  });
});
