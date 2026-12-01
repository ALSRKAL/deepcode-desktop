/**
 * A stable, privacy-preserving id for this computer (DeepCode Studio, 2026-12-02).
 *
 * People created new accounts on the same machine to restart the free trial. The server
 * allows one trial per computer, keyed by this value. It is a salted SHA-256 of the OS
 * machine id, so the raw id never leaves the machine, and it survives reinstalling the
 * app (unlike a random per-install id). Returns undefined when the id cannot be read; the
 * server then treats the app as unverified for trial use.
 */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";

const SALT = "deepcode-studio/trial-device/v1";

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 5_000, windowsHide: true }, (err, stdout) => resolve(err ? "" : String(stdout)));
  });
}

async function rawMachineId(platform: NodeJS.Platform): Promise<string | undefined> {
  if (platform === "win32") {
    const out = await run("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"]);
    return /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{36})/.exec(out)?.[1];
  }
  if (platform === "darwin") {
    const out = await run("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"]);
    return /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out)?.[1];
  }
  for (const file of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
    try {
      const id = (await readFile(file, "utf8")).trim();
      if (id) return id;
    } catch {
      // try the next location
    }
  }
  return undefined;
}

export function fingerprintFromMachineId(id: string): string {
  return createHash("sha256").update(`${SALT}:${id.trim().toLowerCase()}`).digest("hex");
}

let cached: Promise<string | undefined> | undefined;

export function machineFingerprint(platform: NodeJS.Platform = process.platform): Promise<string | undefined> {
  cached ??= rawMachineId(platform)
    .then((id) => (id && id.length >= 8 ? fingerprintFromMachineId(id) : undefined))
    .catch(() => undefined);
  return cached;
}
