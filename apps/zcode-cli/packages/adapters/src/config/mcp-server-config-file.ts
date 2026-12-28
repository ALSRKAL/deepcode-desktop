import type { McpServerConfig } from "@zcode/contracts";
import { resolvePath } from "./file-config.adapter.js";
import { patchMcpServerAdded, patchMcpServerRemoved } from "./file-config-patches.js";
import { atomicWriteJson, withFileConfigLocked } from "./json-config-file.js";

export async function addMcpServerInFileConfig(
  filePath: string,
  name: string,
  server: McpServerConfig,
): Promise<{ added: boolean }> {
  const resolvedPath = resolvePath(filePath);
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const next = patchMcpServerAdded(parsed, name, server);
    if (next) await atomicWriteJson(resolvedPath, next);
    return { added: next !== undefined };
  });
}

export async function removeMcpServerFromFileConfig(filePath: string, name: string): Promise<void> {
  const resolvedPath = resolvePath(filePath);
  await withFileConfigLocked(resolvedPath, async (parsed) => {
    const next = patchMcpServerRemoved(parsed, name);
    if (next) await atomicWriteJson(resolvedPath, next);
  });
}
