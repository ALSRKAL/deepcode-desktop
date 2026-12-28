/**
 * bootstrap 与被它启动的代码之间的约定。读这个对象的代码可能比写它的安装包更新，
 * 因此字段只能增加，不能改变含义。
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LIVE_AGENT_DIR } from "./package.js";

export interface LiveRuntime {
  id: string;
  sequence: number;
  /** 版本目录的真实路径。 */
  root: string;
  /** 安装包里的入口：后台进程和 Worker 经它启动，才能找到安装包里的依赖。 */
  processEntry: string;
}

const KEY = "__DEEPCODE_LIVE__";
type Holder = { [KEY]?: LiveRuntime };

export function setLiveRuntime(runtime: LiveRuntime): void {
  (globalThis as Holder)[KEY] = runtime;
}

export function getLiveRuntime(): LiveRuntime | null {
  return (globalThis as Holder)[KEY] ?? null;
}

export function forkTarget(modulePath: string): { path: string; args: string[] } {
  const live = getLiveRuntime();
  return live
    ? { path: live.processEntry, args: [live.root, modulePath] }
    : { path: modulePath, args: [] };
}

export function workerTarget(url: URL): { url: URL; argv?: string[] } {
  const live = getLiveRuntime();
  if (!live) return { url };
  return { url: pathToFileURL(live.processEntry), argv: [live.root, url.href] };
}

export function liveAgentEntry(segments: readonly string[]): string | null {
  const live = getLiveRuntime();
  return live ? join(live.root, LIVE_AGENT_DIR, ...segments) : null;
}
