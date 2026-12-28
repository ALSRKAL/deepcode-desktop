/**
 * 轻量更新包格式（docs/specs/remote-control-and-light-updates.md）。
 * bootstrap、安装端和打包脚本的测试共用；不依赖 zod，启动路径要尽量小。
 */
import { createHash, createPublicKey, verify } from "node:crypto";

export const LIVE_FORMAT = 1;
/** 应用自身的 JS：窗口、main、host、scheduler。 */
export const LIVE_APP_DIR = "out";
/** Agent 及其内置插件。 */
export const LIVE_AGENT_DIR = "glm";
export const MANIFEST_FILE = "manifest.json";
export const SIGNATURE_FILE = "manifest.sig";

const MAX_FILES = 20_000;
const MAX_TOTAL_BYTES = 600 * 1024 * 1024;

export interface LiveFile {
  path: string;
  sha256: string;
  size: number;
  exec?: true;
}

export interface LiveManifest {
  format: typeof LIVE_FORMAT;
  id: string;
  sequence: number;
  baseVersion: string;
  notes: { ar: string; en: string };
  archive: { sha256: string; size: number };
  files: LiveFile[];
}

export function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function verifySignature(data: Uint8Array, signature: string, publicKey: string): boolean {
  try {
    const key = createPublicKey({
      key: Buffer.from(publicKey, "base64"),
      format: "der",
      type: "spki",
    });
    return (
      key.asymmetricKeyType === "ed25519" &&
      verify(null, data, key, Buffer.from(signature.trim(), "base64"))
    );
  } catch {
    return false;
  }
}

/** 签名之后仍然检查：打包脚本的 bug 也不能写到版本目录以外，或替换原生库。 */
export function isAllowedPath(path: string): boolean {
  const parts = path.split("/");
  return (
    (parts[0] === LIVE_APP_DIR || parts[0] === LIVE_AGENT_DIR) &&
    parts.length > 1 &&
    !/[\\:\0]/.test(path) &&
    parts.every((part) => part !== "" && !/^\.+$/.test(part) && part !== "node_modules") &&
    !/\.(node|so|dll|dylib|exe)$/i.test(path)
  );
}

const isSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isHash = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

export function parseManifest(data: Uint8Array): LiveManifest | null {
  let value: Partial<LiveManifest> | null;
  try {
    value = JSON.parse(Buffer.from(data).toString("utf8")) as Partial<LiveManifest> | null;
  } catch {
    return null;
  }
  if (!value || value.format !== LIVE_FORMAT || !Array.isArray(value.files)) return null;
  const { id, sequence, baseVersion, archive, files } = value;
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9.-]{2,78}$/.test(id)) return null;
  if (!isSize(sequence) || sequence === 0 || typeof baseVersion !== "string" || !baseVersion)
    return null;
  if (!archive || !isHash(archive.sha256) || !isSize(archive.size)) return null;
  if (files.length === 0 || files.length > MAX_FILES) return null;
  const seen = new Set<string>();
  let total = 0;
  for (const file of files) {
    // Windows 与 macOS 默认不区分大小写：只差大小写的两个路径会互相覆盖。
    const key = typeof file?.path === "string" ? file.path.toLowerCase() : "";
    if (!key || seen.has(key) || !isAllowedPath(file.path)) return null;
    if (!isHash(file.sha256) || !isSize(file.size)) return null;
    seen.add(key);
    total += file.size;
  }
  if (total > MAX_TOTAL_BYTES) return null;
  const notes = value.notes ?? { ar: "", en: "" };
  return {
    format: LIVE_FORMAT,
    id,
    sequence,
    baseVersion,
    archive,
    files,
    notes: { ar: String(notes.ar ?? ""), en: String(notes.en ?? "") },
  };
}
