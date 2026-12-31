/** 站点关闭的功能、公告和已就绪的轻量更新（docs/specs/remote-control-and-light-updates.md）。 */
import { useSyncExternalStore } from "react";
import type { DeepCodeAccountBridge, RemoteControlView, RemoteNotice } from "@zcode/shared";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";

const EMPTY: RemoteControlView = { disabled: [], notices: [], readyUpdate: null };
const CLOSED_KEY = "deepcode.closed-notices";
const MAX_CLOSED = 100;

type Store = { subscribe: (listener: () => void) => () => void; read: () => RemoteControlView };
const stores = new WeakMap<DeepCodeAccountBridge, Store>();

/** 每个窗口只向 main 要一次；之后由 main 推送变化。 */
export function remoteControlStore(bridge: DeepCodeAccountBridge): Store {
  const known = stores.get(bridge);
  if (known) return known;
  let view = EMPTY;
  const listeners = new Set<() => void>();
  const set = (next: RemoteControlView) => {
    view = next;
    for (const listener of listeners) listener();
  };
  let pushed = false;
  bridge.onRemoteControlChanged?.((next) => {
    pushed = true;
    set(next);
  });
  // 推送可能比第一次回答先到，此时回答已经过时。
  void bridge.getRemoteControl?.().then(
    (next) => {
      if (!pushed) set(next);
    },
    () => undefined,
  );
  const store: Store = {
    read: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  stores.set(bridge, store);
  return store;
}

const NEVER: Store = { subscribe: () => () => {}, read: () => EMPTY };

export function useRemoteControl(): RemoteControlView {
  const bridge = useOptionalPlatform()?.deepcode;
  const store = bridge?.getRemoteControl ? remoteControlStore(bridge) : NEVER;
  return useSyncExternalStore(store.subscribe, store.read, store.read);
}

export function useRemotelyOff(feature: string): boolean {
  return useRemoteControl().disabled.includes(feature);
}

export function readClosedNotices(storage: Pick<Storage, "getItem">): string[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(CLOSED_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function closeNotice(storage: Pick<Storage, "getItem" | "setItem">, id: string): string[] {
  const closed = [...readClosedNotices(storage).filter((item) => item !== id), id].slice(-MAX_CLOSED);
  try {
    storage.setItem(CLOSED_KEY, JSON.stringify(closed));
  } catch {
    // 存不下时只在本次运行里保持关闭。
  }
  return closed;
}

/** 一次只显示一条：警告在前，其余保持站点给的顺序。 */
export function nextNotice(
  notices: readonly RemoteNotice[],
  closed: readonly string[],
): RemoteNotice | null {
  const open = notices.filter(({ id, gift }) => !gift && !closed.includes(id));
  return open.find(({ tone }) => tone === "warning") ?? open[0] ?? null;
}

/** 礼物不进“已关闭”名单：旧版本里关掉的同一条，更新后仍然能领。 */
export function nextGift(
  notices: readonly RemoteNotice[],
  hidden: readonly string[],
): RemoteNotice | null {
  return notices.find(({ id, gift }) => gift && !hidden.includes(id)) ?? null;
}
