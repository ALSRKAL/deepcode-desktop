import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { BrowserConsoleLog } from "./browserConsoleLog.js";

function setup() {
  const guest = new EventEmitter();
  const log = new BrowserConsoleLog();
  return { guest, log, detach: log.attach(guest) };
}
const error = (message: string) => ({
  level: "error",
  message,
  lineNumber: 4,
  sourceId: "http://localhost:3000/a.js",
});

describe("BrowserConsoleLog", () => {
  it("keeps errors and warnings with their source, not ordinary logs", () => {
    const { guest, log } = setup();
    guest.emit("console-message", error("boom"));
    guest.emit("console-message", { level: "info", message: "hello" });
    guest.emit("console-message", { level: "warning", message: "careful" });
    expect(log.list()).toEqual([
      { level: "error", text: "boom", source: "http://localhost:3000/a.js:4" },
      { level: "warning", text: "careful" },
    ]);
  });

  it("forgets the old page's errors on a new page but not on an in-page route change", () => {
    const { guest, log } = setup();
    guest.emit("console-message", error("old"));
    guest.emit("did-start-navigation", { isMainFrame: true, isSameDocument: true });
    guest.emit("did-start-navigation", { isMainFrame: false, isSameDocument: false });
    expect(log.list()).toHaveLength(1);
    guest.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    expect(log.list()).toEqual([]);
  });

  it("does not repeat identical messages or grow without limit", () => {
    const { guest, log } = setup();
    guest.emit("console-message", error("same"));
    guest.emit("console-message", error("same"));
    expect(log.list()).toHaveLength(1);
    for (let index = 0; index < 80; index += 1) guest.emit("console-message", error(`e${index}`));
    expect(log.list()).toHaveLength(50);
    expect(log.list().at(-1)?.text).toBe("e79");
  });

  it("stops listening after it is detached", () => {
    const { guest, log, detach } = setup();
    detach();
    guest.emit("console-message", error("late"));
    expect(log.list()).toEqual([]);
    expect(guest.eventNames()).toEqual([]);
  });
});
