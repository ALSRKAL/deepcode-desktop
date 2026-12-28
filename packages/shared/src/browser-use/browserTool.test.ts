import { describe, expect, it } from "vitest";
import {
  isFreeBrowserToolCall,
  isLocalBrowserPageUrl,
  isPathInsideDirectory,
  parseBrowserToolInput,
  parseBrowserToolLocation,
} from "./browserTool.js";

const workspacePath = "/home/user/shop";
const free = (args: unknown, pageUrl?: string) =>
  isFreeBrowserToolCall({ arguments: args, pageUrl, workspacePath });

describe("browser tool addresses", () => {
  it("reads the ways people write a local address", () => {
    for (const raw of ["localhost:3000/cart", "http://localhost:3000/cart", ":3000/cart"]) {
      expect(parseBrowserToolLocation(raw)).toEqual({
        kind: "url",
        url: "http://localhost:3000/cart",
      });
    }
    expect(parseBrowserToolLocation("http://0.0.0.0:5173")).toEqual({
      kind: "url",
      url: "http://localhost:5173/",
    });
    expect(parseBrowserToolLocation("index.html")).toEqual({ kind: "file", path: "index.html" });
    expect(parseBrowserToolLocation("file:///C:/shop/index.html")).toEqual({
      kind: "file",
      path: "C:/shop/index.html",
    });
    expect(parseBrowserToolLocation("example.com/a")).toEqual({
      kind: "url",
      url: "https://example.com/a",
    });
  });

  it("refuses other schemes and addresses that hide the real host", () => {
    for (const raw of [
      "javascript:alert(1)",
      "chrome://settings",
      "http://localhost:3000@evil.example/",
      "",
    ]) {
      expect(parseBrowserToolLocation(raw)).toBeNull();
    }
  });

  it("does not take look-alike hosts for this computer", () => {
    expect(isLocalBrowserPageUrl("http://127.0.0.1:8080/")).toBe(true);
    expect(isLocalBrowserPageUrl("http://shop.localhost:8080/")).toBe(true);
    expect(isLocalBrowserPageUrl("http://localhost.evil.example/")).toBe(false);
    expect(isLocalBrowserPageUrl("http://127.0.0.1.evil.example/")).toBe(false);
    expect(isLocalBrowserPageUrl("http://192.168.1.4:3000/")).toBe(false);
  });

  it("keeps project files inside the project", () => {
    expect(isPathInsideDirectory("a/index.html", workspacePath)).toBe(true);
    expect(isPathInsideDirectory("../other/index.html", workspacePath)).toBe(false);
    expect(isPathInsideDirectory("/home/user/shop2/index.html", workspacePath)).toBe(false);
    expect(isPathInsideDirectory("c:/shop/a.html", "C:\\Shop")).toBe(true);
  });
});

describe("which browser steps need the user", () => {
  it("lets the agent use the user's own local pages", () => {
    expect(free({ action: "open", url: "http://localhost:3000" })).toBe(true);
    expect(free({ action: "open", url: "index.html" })).toBe(true);
    expect(free({ action: "click", target: "Save" }, "http://localhost:3000/")).toBe(true);
  });

  it("asks before opening or acting on any other site", () => {
    expect(free({ action: "open", url: "https://example.com" })).toBe(false);
    expect(free({ action: "open", url: "/etc/x.html" })).toBe(false);
    for (const action of ["click", "type", "select", "press", "dialog"]) {
      expect(free({ action, target: "Buy", text: "x", key: "Enter" }, "https://example.com/")).toBe(
        false,
      );
    }
  });

  it("asks before acting when the page is unknown, but not before looking", () => {
    expect(free({ action: "click", target: "Save" })).toBe(false);
    expect(free({ action: "read" })).toBe(true);
    expect(free({ action: "screenshot" }, "https://example.com/")).toBe(true);
  });

  it("treats empty optional fields as missing", () => {
    expect(
      parseBrowserToolInput({ action: "open", url: "http://localhost:1", target: "", nth: null }),
    ).toEqual({ action: "open", url: "http://localhost:1" });
    expect(parseBrowserToolInput({ action: "fly" })).toBeNull();
  });
});
