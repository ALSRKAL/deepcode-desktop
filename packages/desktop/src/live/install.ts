/** 下载、核对并安装轻量更新；安装后下次启动才生效。 */
import { chmod, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";
import type { LightUpdateOffer } from "@zcode/shared";
import {
  MANIFEST_FILE,
  SIGNATURE_FILE,
  parseManifest,
  sha256,
  verifySignature,
  type LiveManifest,
} from "./package.js";
import { readState, versionDir, writeState, type LiveState } from "./store.js";

const decompress = promisify(brotliDecompress);
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 20 * 60_000;

export interface InstallOptions {
  liveDir: string;
  baseVersion: string;
  publicKey: string;
  fetchImpl: typeof fetch;
  /** 测试用站点在回环地址上；正式下载只走 https。 */
  allowLoopback: boolean;
}

export class LiveInstallError extends Error {}

/** 这台电脑要不要装它。正在用的、见过更新的、已拒绝的都不要。 */
export function wantsOffer(state: LiveState, offer: LightUpdateOffer, baseVersion: string): boolean {
  if (state.refused.some(({ id }) => id === offer.id)) return false;
  return state.highest?.baseVersion !== baseVersion || offer.sequence > state.highest.sequence;
}

function checkUrl(value: string, allowLoopback: boolean): string {
  const url = new URL(value);
  const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !(allowLoopback && loopback && url.protocol === "http:"))
    throw new LiveInstallError("insecure_url");
  return url.href;
}

async function download(url: string, max: number, options: InstallOptions): Promise<Buffer> {
  const response = await options.fetchImpl(checkUrl(url, options.allowLoopback), {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok || !response.body) throw new LiveInstallError(`http_${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > max) throw new LiveInstallError("too_large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function unpack(manifest: LiveManifest, archive: Buffer, target: string): Promise<void> {
  const total = manifest.files.reduce((sum, file) => sum + file.size, 0);
  const data = await decompress(archive, { maxOutputLength: Math.max(total, 1) });
  if (data.byteLength !== total) throw new LiveInstallError("wrong_size");
  let offset = 0;
  for (const file of manifest.files) {
    const bytes = data.subarray(offset, offset + file.size);
    offset += file.size;
    if (sha256(bytes) !== file.sha256) throw new LiveInstallError("wrong_file");
    const path = join(target, file.path);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    if (file.exec && process.platform !== "win32") await chmod(path, 0o755);
  }
  // 与安装包一致：out 是 ES module；glm 向上找不到 type，按 CommonJS 处理。
  await writeFile(join(target, "out", "package.json"), '{"type":"module"}\n');
  await writeFile(join(target, "package.json"), "{}\n");
}

export async function installLightUpdate(
  offer: LightUpdateOffer,
  options: InstallOptions,
): Promise<LiveManifest> {
  const manifestBytes = await download(offer.manifestUrl, MAX_MANIFEST_BYTES, options);
  const signature = (await download(offer.signatureUrl, 1024, options)).toString("utf8");
  if (!verifySignature(manifestBytes, signature, options.publicKey))
    throw new LiveInstallError("bad_signature");
  const manifest = parseManifest(manifestBytes);
  if (!manifest) throw new LiveInstallError("bad_manifest");
  if (manifest.id !== offer.id || manifest.sequence !== offer.sequence)
    throw new LiveInstallError("not_the_offer");
  if (manifest.baseVersion !== options.baseVersion) throw new LiveInstallError("other_version");
  if (manifest.archive.size > MAX_ARCHIVE_BYTES) throw new LiveInstallError("too_large");

  const archive = await download(offer.archiveUrl, manifest.archive.size, options);
  if (sha256(archive) !== manifest.archive.sha256) throw new LiveInstallError("wrong_archive");

  const finalDir = versionDir(options.liveDir, manifest.id);
  const temporary = `${finalDir}.tmp-${process.pid}`;
  await rm(temporary, { recursive: true, force: true });
  try {
    await unpack(manifest, archive, temporary);
    await writeFile(join(temporary, MANIFEST_FILE), manifestBytes);
    await writeFile(join(temporary, SIGNATURE_FILE), signature);
    await rm(finalDir, { recursive: true, force: true });
    await rename(temporary, finalDir);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }

  const state = readState(options.liveDir);
  const { id, sequence, baseVersion } = manifest;
  const current = state.active;
  writeState(options.liveDir, {
    ...state,
    active: { id, sequence, baseVersion, starts: 0, proven: false },
    previous: current?.proven && current.baseVersion === baseVersion ? current : state.previous,
    highest: { baseVersion, sequence },
  });
  return manifest;
}

/** 删掉不会再用的版本目录。运行中的那个永远保留。 */
export async function pruneVersions(liveDir: string, runningId: string | null): Promise<void> {
  const state = readState(liveDir);
  const keep = new Set([runningId, state.active?.id, state.previous?.id]);
  const parent = join(liveDir, "versions");
  const names = await readdir(parent).catch(() => [] as string[]);
  for (const name of names) {
    // rm 不会跟随链接，安装目录里的依赖不受影响。
    if (!keep.has(name)) await rm(join(parent, name), { recursive: true, force: true });
  }
}

/** 主窗口和后台都就绪了：以后启动不再计数。 */
export function markProven(liveDir: string, running: { id: string; sequence: number }, baseVersion: string): void {
  const state = readState(liveDir);
  const { id: runningId, sequence } = running;
  // 同时打开的第二个进程可能刚好把它判成“没启动起来”。
  const wronglyRefused = state.refused.some(
    ({ id, reason }) => id === runningId && reason === "did_not_start",
  );
  if (state.active?.id !== runningId && !wronglyRefused) return;
  if (state.active?.id === runningId && state.active.proven) return;
  writeState(liveDir, {
    ...state,
    active: { id: runningId, sequence, baseVersion, starts: 0, proven: true },
    refused: state.refused.filter(({ id }) => id !== runningId),
  });
}

/** 站点停用的更新：下次启动回到之前的版本。返回是否有变化。 */
export function applyStopped(liveDir: string, stopped: readonly string[]): boolean {
  const before = readState(liveDir);
  let state = before;
  const hit = (item: LiveState["active"]) => item !== null && stopped.includes(item.id);
  if (hit(state.previous)) state = { ...state, previous: null };
  if (hit(state.active)) {
    const { id, baseVersion } = state.active!;
    state = {
      ...state,
      active: state.previous,
      previous: null,
      refused: [...state.refused, { id, baseVersion, reason: "stopped" }],
    };
  }
  if (state === before) return false;
  writeState(liveDir, state);
  return true;
}
