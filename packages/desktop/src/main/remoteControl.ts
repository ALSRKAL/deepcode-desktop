/**
 * 站点对已安装应用的远程控制与轻量更新的下载（docs/specs/remote-control-and-light-updates.md）。
 * 与 autoUpdater 完全独立：完整版本仍由它负责。
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  NO_REMOTE_CONTROL,
  REMOTE_CONTROL_FILE,
  parseRemoteControl,
  type LightUpdateOffer,
  type RemoteControl,
  type RemoteControlView,
} from "@zcode/shared";
import {
  applyStopped,
  installLightUpdate,
  markProven,
  pruneVersions,
  wantsOffer,
} from "../live/install.js";
import { readState, writeState } from "../live/store.js";

const POLL_MS = 10 * 60_000;
const FIRST_POLL_MS = 3_000;
/** 窗口重新获得焦点时，离上次询问至少这么久才再问。 */
const FOCUS_MS = 2 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 512 * 1024;

export interface RemoteControlDeps {
  origin: string;
  baseVersion: string;
  /** 用户数据目录（可自定义），Agent 从这里读。 */
  dataDir: () => string;
  liveDir: string;
  /** 空：这个安装包不接受轻量更新。 */
  livePublicKey: string;
  running: { id: string; sequence: number } | null;
  deviceKey: () => Promise<string | null>;
  broadcast: (view: RemoteControlView) => void;
  fetchImpl?: typeof fetch;
  now?: () => number;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
}

export interface RemoteControlClient {
  start(): Promise<void>;
  refresh(): Promise<void>;
  onFocus(): void;
  /** 领取站点送的计划；失败时返回 false，不抛错。 */
  claimGift(id: string): Promise<boolean>;
  view(): RemoteControlView;
  /** 主窗口与后台都就绪。 */
  ready(): void;
  dispose(): void;
}

function isLoopback(origin: string): boolean {
  return ["127.0.0.1", "localhost"].includes(new URL(origin).hostname);
}

export function createRemoteControl(deps: RemoteControlDeps): RemoteControlClient {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const file = () => join(deps.dataDir(), ...REMOTE_CONTROL_FILE);
  let control: RemoteControl = NO_REMOTE_CONTROL;
  let readyUpdate: RemoteControlView["readyUpdate"] = null;
  let lastAsked = 0;
  let asking: Promise<void> | null = null;
  let installing: Promise<void> | null = null;
  let timer: NodeJS.Timeout | null = null;
  let lastSent = "";

  const view = (): RemoteControlView => ({
    disabled: control.disabled,
    notices: control.notices,
    readyUpdate,
  });

  const announce = () => {
    const next = JSON.stringify(view());
    if (next === lastSent) return;
    lastSent = next;
    deps.broadcast(view());
  };

  async function save(answer: RemoteControl): Promise<void> {
    const path = file();
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.${process.pid}`;
    await writeFile(temporary, JSON.stringify(answer), { mode: 0o600 });
    await rename(temporary, path);
  }

  /** 设备密钥只通过 https（或本机）发送。 */
  async function authorization(): Promise<{ authorization?: string }> {
    const secure = new URL(deps.origin).protocol === "https:" || isLoopback(deps.origin);
    const key = secure ? await deps.deviceKey().catch(() => null) : null;
    return key ? { authorization: `Bearer ${key}` } : {};
  }

  async function claimGift(id: string): Promise<boolean> {
    try {
      const response = await fetchImpl(new URL("/api/v1/client/gift", deps.origin), {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authorization()) },
        body: JSON.stringify({ id }),
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) return false;
      // 立刻从本地答案里去掉，否则断网重启后会再问一次。
      control = { ...control, notices: control.notices.filter((notice) => notice.id !== id) };
      await save(control).catch(() => undefined);
      announce();
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      deps.logger.warn("[remote-control] gift not claimed", { reason });
      return false;
    }
  }

  async function ask(): Promise<RemoteControl | null> {
    const url = new URL("/api/v1/client/control", deps.origin);
    // 站点只需要知道版本和灰度号；不发送任何能认出用户的内容。
    url.searchParams.set("v", deps.baseVersion);
    url.searchParams.set("b", String(liveBucket()));
    // 旧版本不会显示礼物窗口，站点只把礼物发给说自己会显示的版本。
    url.searchParams.set("g", "1");
    const response = await fetchImpl(url, {
      headers: { accept: "application/json", ...(await authorization()) },
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const text = await response.text();
    return text.length > MAX_ANSWER_BYTES ? null : parseRemoteControl(JSON.parse(text));
  }

  /** 第一次询问前就要固定下来，否则每次启动都会换一个灰度号。 */
  function liveBucket(): number {
    const state = readState(deps.liveDir);
    writeState(deps.liveDir, state);
    return state.bucket;
  }

  async function install(offer: LightUpdateOffer): Promise<void> {
    try {
      const manifest = await installLightUpdate(offer, {
        liveDir: deps.liveDir,
        baseVersion: deps.baseVersion,
        publicKey: deps.livePublicKey,
        fetchImpl,
        allowLoopback: isLoopback(deps.origin),
      });
      readyUpdate = { id: manifest.id, notes: manifest.notes };
      deps.logger.info("[light-update] ready for the next start", { id: manifest.id });
      announce();
    } catch (error) {
      // 没装上不影响正在用的版本；下一次询问会再试。
      const reason = error instanceof Error ? error.message : String(error);
      deps.logger.warn("[light-update] not installed", { id: offer.id, reason });
    }
  }

  async function apply(answer: RemoteControl): Promise<void> {
    control = answer;
    await save(answer);
    if (applyStopped(deps.liveDir, answer.stopped)) {
      deps.logger.info("[light-update] stopped by the site; the earlier version starts next time");
      if (readyUpdate && answer.stopped.includes(readyUpdate.id)) readyUpdate = null;
    }
    announce();
    const offer = answer.live;
    if (!offer || !deps.livePublicKey || installing) return;
    if (!wantsOffer(readState(deps.liveDir), offer, deps.baseVersion)) return;
    // 下载可能要几分钟，不能挡住下一次询问：“停用”必须随时能到。
    installing = install(offer).finally(() => {
      installing = null;
    });
  }

  const refresh = (): Promise<void> => {
    asking ??= (async () => {
      lastAsked = now();
      try {
        const answer = await ask();
        if (answer) await apply(answer);
      } catch (error) {
        // 离线或站点关机：继续用上一次的答案。
        const reason = error instanceof Error ? error.message : String(error);
        deps.logger.info("[remote-control] site not reached", { reason });
      } finally {
        asking = null;
      }
    })();
    return asking;
  };

  return {
    async start() {
      try {
        control = parseRemoteControl(JSON.parse(await readFile(file(), "utf8"))) ?? control;
      } catch {
        // 第一次运行。
      }
      announce();
      // 必须在第一次询问之前做完：与安装同时进行时，会把刚解压、还没登记的版本当成旧文件删掉。
      await pruneVersions(deps.liveDir, deps.running?.id ?? null).catch((error: unknown) =>
        deps.logger.warn("[light-update] old files not removed", { reason: String(error) }),
      );
      timer = setTimeout(function next() {
        void refresh();
        timer = setTimeout(next, POLL_MS);
        timer.unref();
      }, FIRST_POLL_MS);
      timer.unref();
    },
    refresh,
    claimGift,
    onFocus() {
      if (lastAsked > 0 && now() - lastAsked > FOCUS_MS) void refresh();
    },
    view,
    ready() {
      if (deps.running) markProven(deps.liveDir, deps.running, deps.baseVersion);
    },
    dispose() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
