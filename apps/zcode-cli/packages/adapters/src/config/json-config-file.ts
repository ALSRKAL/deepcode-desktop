// config.json 的读取、跨进程加锁与原子写入
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { withFileLock } from "@zcode/shared/node";
import { isNodeError, isRecord } from "./json-record.js";

async function readJsonConfigFile(filePath: string): Promise<Record<string, unknown>> {
  let content: string;
  try {
    content = await readFile(filePath, "utf-8");
  } catch (error) {
    throw new Error(`Unable to read config file: ${filePath}`, { cause: error });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new Error(`Unable to parse config file as JSON: ${filePath}`, { cause: error });
  }

  if (!isRecord(parsed)) {
    throw new Error(`Config file must contain a JSON object: ${filePath}`);
  }

  return parsed;
}

/**
 * 在跨进程锁内完成 config.json 的读-改-写。
 *
 * Bug 原因：config.json 由 Main、Host 与 CLI 三个进程共同写入，CLI 侧原先锁外读、锁外写，
 * 后写的一方用旧快照整文件覆盖其他进程刚写入的字段（跨进程丢更新）。
 * 修复依据：与 credentialService 相同，让跨进程锁覆盖读取、合并和原子替换的全过程。
 *
 * 读取沿用 readJsonConfigFileOrEmpty：ENOENT 视为空配置，其他错误（含 JSON 损坏）上抛，
 * 不把损坏文件静默当成空配置后整文件写回。
 */
export async function withFileConfigLocked<T>(
  filePath: string,
  operation: (parsed: Record<string, unknown>) => T | Promise<T>,
): Promise<T> {
  return withFileLock(filePath, async () => operation(await readJsonConfigFileOrEmpty(filePath)));
}

export async function readJsonConfigFileOrEmpty(filePath: string): Promise<Record<string, unknown>> {
  try {
    return await readJsonConfigFile(filePath);
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (isNodeError(cause) && cause.code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

export async function atomicWriteJson(filePath: string, value: Record<string, unknown>): Promise<void> {
  const directory = dirname(filePath);
  await mkdir(directory, { recursive: true });
  const tempPath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${Date.now()}.${Math.random()
      .toString(16)
      .slice(2)}.tmp`,
  );
  const content = `${JSON.stringify(value, null, 2)}\n`;

  try {
    await writeFile(tempPath, content, { mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => undefined);
    throw new Error(`Unable to write config file: ${filePath}`, { cause: error });
  }
}
