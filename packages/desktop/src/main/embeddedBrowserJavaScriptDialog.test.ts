import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "@zcode/shared";

const showMessageBoxSync = vi.fn<(parent: unknown, options: Record<string, unknown>) => number>();

vi.mock("electron", () => ({
  BrowserWindow: { fromId: () => ({ isDestroyed: () => false }) },
  dialog: { showMessageBoxSync },
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  webContents: {
    fromId: () => ({
      getType: () => "webview",
      getURL: () => "http://localhost:5173/",
      isDestroyed: () => false,
      off: () => undefined,
      once: () => undefined,
      removeListener: () => undefined,
    }),
  },
}));

const { EmbeddedBrowserJavaScriptDialogController } =
  await import("./embeddedBrowserJavaScriptDialog.js");

function open(locale: Locale, tabId: string, type: "alert" | "confirm") {
  const controller = new EmbeddedBrowserJavaScriptDialogController({
    iconPath: "icon.png",
    getLocale: () => locale,
    logger: { warn: vi.fn() },
  });
  controller.bindGuest(tabId, 7, 1);
  return controller.handleDialogRequest(7, "http://localhost:5173/", { type, message: "؟" });
}

describe("alert and confirm on pages in the user's browser tabs", () => {
  beforeEach(() => showMessageBoxSync.mockReset().mockReturnValue(1));

  it("speaks Arabic and keeps the address readable", () => {
    expect(open("ar", "browser:1", "confirm")).toEqual({ handled: true, value: true });
    expect(showMessageBoxSync.mock.lastCall?.[1]).toMatchObject({
      buttons: ["إلغاء", "موافق"],
      message: "رسالة من \u2066localhost:5173\u2069",
    });
  });

  it("speaks English and has one button for alert", () => {
    expect(open("en-US", "browser:1", "alert")).toEqual({ handled: true });
    expect(showMessageBoxSync.mock.lastCall?.[1]).toMatchObject({
      buttons: ["OK"],
      message: "localhost:5173 says",
    });
  });

  it("leaves dialogs on the agent's own tabs to the agent", () => {
    expect(open("ar", "agent-tab", "confirm")).toEqual({ handled: false });
    expect(showMessageBoxSync).not.toHaveBeenCalled();
  });
});
