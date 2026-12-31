import { describe, expect, it } from "vitest";
import type { DeepCodeAccountBridge, RemoteControlView, RemoteNotice } from "@zcode/shared";
import { closeNotice, nextGift, nextNotice, readClosedNotices, remoteControlStore } from "./remoteControl.js";

const notice = (id: string, tone: RemoteNotice["tone"] = "info"): RemoteNotice => ({
  id,
  tone,
  text: { ar: id, en: id },
  linkPath: null,
  gift: false,
});
const memory = (start?: string) => {
  let value: string | null = start ?? null;
  return { getItem: () => value, setItem: (_key: string, next: string) => void (value = next) };
};

describe("announcements", () => {
  it("shows warnings first, one at a time, and never one that was closed", () => {
    const all = [notice("a"), notice("b", "warning"), notice("c")];
    expect(nextNotice(all, [])?.id).toBe("b");
    expect(nextNotice(all, ["b"])?.id).toBe("a");
    expect(nextNotice(all, ["a", "b", "c"])).toBeNull();
  });

  it("a gift is never news: closing news does not lose it, and Cancel only hides it", () => {
    const all = [notice("a"), { ...notice("g"), gift: true }];
    expect(nextNotice(all, ["a"])).toBeNull();
    expect(nextGift(all, [])?.id).toBe("g");
    expect(nextGift(all, ["g"])).toBeNull();
  });

  it("remembers closed ones and survives damaged storage", () => {
    const storage = memory("{broken");
    expect(readClosedNotices(storage)).toEqual([]);
    closeNotice(storage, "a");
    closeNotice(storage, "b");
    expect(closeNotice(storage, "a")).toEqual(["b", "a"]);
    expect(readClosedNotices(storage)).toEqual(["b", "a"]);
  });
});

it("a change that arrives before the first answer is not overwritten by it", async () => {
  const view = (disabled: string[]): RemoteControlView => ({ disabled, notices: [], readyUpdate: null });
  let push!: (next: RemoteControlView) => void;
  let answer!: (next: RemoteControlView) => void;
  const bridge = {
    getRemoteControl: () => new Promise<RemoteControlView>((resolve) => (answer = resolve)),
    onRemoteControlChanged: (handler: typeof push) => {
      push = handler;
      return () => {};
    },
  } as unknown as DeepCodeAccountBridge;
  const store = remoteControlStore(bridge);
  push(view(["pdf"]));
  answer(view([]));
  await Promise.resolve();
  await Promise.resolve();
  expect(store.read().disabled).toEqual(["pdf"]);
  expect(remoteControlStore(bridge)).toBe(store);
});
