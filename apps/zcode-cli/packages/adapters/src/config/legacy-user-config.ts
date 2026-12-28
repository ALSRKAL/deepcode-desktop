import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ZCODE_AGENT_STORAGE_DIR_NAME, ZCODE_USER_DATA_DIR_NAME } from "@zcode/shared";
import {
  atomicWriteJson,
  readJsonConfigFileOrEmpty,
  withFileConfigLocked,
} from "./json-config-file.js";
import { isRecord } from "./json-record.js";

const MARKER_FILE = ".zcodium-config-imported";

/**
 * 把 Agent 过去写在 `~/.zcodium/cli/config.json` 的配置合并进设置页使用的
 * `~/.deepcode/cli/config.json`，只做一次。
 *
 * 根因：改名只覆盖了设置页，Agent 一直读写旧文件；直接换路径会丢掉用户已保存的插件开关。
 * 新文件已有的值优先；旧文件不删除（同机的其他产品可能仍在使用）。
 */
export async function importLegacyUserConfigOnce(
  home: string = homedir(),
): Promise<{ imported: boolean }> {
  const target = join(home, ZCODE_USER_DATA_DIR_NAME, "cli", "config.json");
  const legacy = join(home, ZCODE_AGENT_STORAGE_DIR_NAME, "cli", "config.json");
  const marker = join(dirname(target), MARKER_FILE);
  if (existsSync(marker) || !existsSync(legacy)) return { imported: false };

  await mkdir(dirname(target), { recursive: true });
  return withFileConfigLocked(target, async (current) => {
    if (existsSync(marker)) return { imported: false };
    const previous = await readJsonConfigFileOrEmpty(legacy);
    await atomicWriteJson(target, mergeMissing(current, previous));
    // 标记在写入成功之后落盘：中途失败时下次启动会重试，重复合并的结果不变。
    await writeFile(marker, "", { mode: 0o600 });
    return { imported: true };
  });
}

function mergeMissing(
  current: Record<string, unknown>,
  previous: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...current };
  for (const [key, value] of Object.entries(previous)) {
    const existing = merged[key];
    if (existing === undefined) merged[key] = value;
    else if (isRecord(existing) && isRecord(value)) merged[key] = mergeMissing(existing, value);
  }
  return merged;
}
