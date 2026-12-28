/** 决定这次启动用安装版本还是轻量更新。运行在其他任何应用代码之前，因此只做必要的事。 */
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  LIVE_AGENT_DIR,
  LIVE_APP_DIR,
  MANIFEST_FILE,
  SIGNATURE_FILE,
  parseManifest,
  sha256,
  verifySignature,
  type LiveManifest,
} from "./package.js";
import { readState, refuse, versionDir, writeState, type InstalledLive } from "./store.js";

export const MAX_UNPROVEN_STARTS = 2;
export const NO_LIVE_FLAG = "--no-live-update";

export interface LiveBootOptions {
  liveDir: string;
  baseVersion: string;
  publicKey: string;
  resourcesPath: string;
}

export interface LiveBoot {
  id: string;
  sequence: number;
  root: string;
}

/**
 * 以完整权限运行的代码每次都核对哈希；界面与 Agent 文件很多，只核对大小，
 * 它们在安装时已逐个核对过哈希。
 */
function needsHash(path: string): boolean {
  return path.startsWith(`${LIVE_APP_DIR}/`) && !path.startsWith(`${LIVE_APP_DIR}/renderer/`);
}

export function verifyInstalled(
  root: string,
  item: Pick<InstalledLive, "id" | "baseVersion">,
  publicKey: string,
): LiveManifest | null {
  try {
    const data = readFileSync(join(root, MANIFEST_FILE));
    if (!verifySignature(data, readFileSync(join(root, SIGNATURE_FILE), "utf8"), publicKey))
      return null;
    const manifest = parseManifest(data);
    if (manifest?.id !== item.id || manifest.baseVersion !== item.baseVersion) return null;
    for (const file of manifest.files) {
      const path = join(root, file.path);
      if (statSync(path).size !== file.size) return null;
      if (needsHash(file.path) && sha256(readFileSync(path)) !== file.sha256) return null;
    }
    return manifest;
  } catch {
    return null;
  }
}

/**
 * Agent 的第三方依赖留在安装目录，这里只放链接。每次启动都重新核对：
 * AppImage 每次挂载到不同的位置，Windows 用户也可能换过安装目录。
 */
export function linkInstalledModules(root: string, resourcesPath: string): void {
  for (const parts of [
    [LIVE_AGENT_DIR, "node_modules"],
    [LIVE_AGENT_DIR, "packages", "node-repl-host", "dist", "mcp", "node_modules"],
  ]) {
    const target = join(resourcesPath, ...parts);
    const link = join(root, ...parts);
    if (!statSync(target, { throwIfNoEntry: false })) continue;
    const existing = lstatSync(link, { throwIfNoEntry: false });
    if (existing?.isSymbolicLink() && readlinkSync(link) === target) continue;
    if (existing) rmSync(link, { recursive: true, force: true });
    mkdirSync(dirname(link), { recursive: true });
    // junction 不需要管理员权限；其他平台忽略这个参数。
    symlinkSync(target, link, "junction");
  }
}

export function chooseLiveVersion(options: LiveBootOptions): LiveBoot | null {
  if (!options.publicKey) return null;
  let state = readState(options.liveDir);
  // 最多两轮：active，然后是它之前那个。
  for (let round = 0; round < 2; round += 1) {
    const item = state.active;
    if (!item || item.baseVersion !== options.baseVersion) return null;
    const root = versionDir(options.liveDir, item.id);
    const reason =
      !item.proven && item.starts >= MAX_UNPROVEN_STARTS
        ? "did_not_start"
        : verifyInstalled(root, item, options.publicKey)
          ? null
          : "files_changed";
    if (reason) {
      state = refuse(state, item, reason);
      writeState(options.liveDir, state);
      continue;
    }
    linkInstalledModules(root, options.resourcesPath);
    if (!item.proven) {
      writeState(options.liveDir, { ...state, active: { ...item, starts: item.starts + 1 } });
    }
    return { id: item.id, sequence: item.sequence, root: realpathSync(root) };
  }
  return null;
}

/** 加载时就抛错：不必等第二次启动。 */
export function refuseAfterCrash(liveDir: string, id: string): void {
  const state = readState(liveDir);
  if (state.active?.id === id) writeState(liveDir, refuse(state, state.active, "crashed"));
}
