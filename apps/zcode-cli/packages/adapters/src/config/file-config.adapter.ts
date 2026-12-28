// File Config Adapter - Load and patch JSON configuration files

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { RuntimeConfigPatch, UiLocale } from "@zcode/contracts";
import { ZCODE_USER_DATA_DIR_NAME } from "@zcode/shared";
import { z } from "zod";
import {
  canonicalizePluginId,
  parseConfigFileToRuntimePatchWithDiagnostics,
  pluginIdAliases,
  type ConfigDiagnostic,
} from "./schema.js";
import {
  migratePluginConfigInFile,
  persistPluginConfigMigration,
} from "./file-config-migration.js";
import {
  patchPluginEnabled,
  patchPluginOptions,
  patchPluginRemoved,
  patchUiLocale,
} from "./file-config-patches.js";
import { atomicWriteJson, withFileConfigLocked } from "./json-config-file.js";
import { isRecord } from "./json-record.js";

interface FileConfigOptions {
  baseDir?: string;
  configFileName?: string;
}

export interface LoadedConfig {
  config: RuntimeConfigPatch;
  diagnostics: ConfigDiagnostic[];
  path: string;
  loaded: boolean;
}

export interface UiLocalePatchResult {
  locale: UiLocale;
  path: string;
}

export interface PluginEnabledPatchResult {
  enabled: boolean;
  path: string;
  pluginId: string;
}

export interface PluginOptionsPatchResult {
  clearedOptionKeys: string[];
  options: Record<string, string | number | boolean>;
  path: string;
  pluginId: string;
}

export interface PluginRemovePatchResult {
  path: string;
  pluginId: string;
  removedEnabled: boolean;
  removedOptions: boolean;
}

const DEFAULT_CONFIG_FILE = "config.json";
const DEFAULT_BASE_DIR = `~/${ZCODE_USER_DATA_DIR_NAME}/cli`;

/**
 * Resolve path with ~ expansion
 */
export function resolvePath(path: string): string {
  if (path.startsWith("~/")) {
    return join(homedir(), path.slice(2));
  }
  return resolve(path);
}

/**
 * Load configuration from a JSON file
 */
export function loadFileConfig(filePath?: string, options: FileConfigOptions = {}): LoadedConfig {
  const resolvedPath = filePath
    ? resolvePath(filePath)
    : join(
        resolvePath(options.baseDir ?? DEFAULT_BASE_DIR),
        options.configFileName ?? DEFAULT_CONFIG_FILE,
      );

  if (!existsSync(resolvedPath)) {
    return {
      config: {},
      diagnostics: [],
      path: resolvedPath,
      loaded: false,
    };
  }

  try {
    const content = readFileSync(resolvedPath, "utf-8");
    const parsed = JSON.parse(content);
    const migrated = migratePluginConfigInFile(parsed);
    if (migrated) {
      // 仅装载态归一化会让旧 key 永久留在磁盘，后续版本无法安全删除迁移逻辑。
      persistPluginConfigMigration(resolvedPath, migrated);
    }
    const result = parseConfigFileToRuntimePatchWithDiagnostics(parsed);

    return {
      config: result.config,
      diagnostics: attachDiagnosticFilePath(result.diagnostics, resolvedPath),
      path: resolvedPath,
      loaded: true,
    };
  } catch (error) {
    return {
      config: {},
      diagnostics: [createConfigFileInvalidDiagnostic(error, resolvedPath)],
      path: resolvedPath,
      loaded: false,
    };
  }
}

function createConfigFileInvalidDiagnostic(error: unknown, filePath: string): ConfigDiagnostic {
  return {
    code: "config_file_invalid",
    filePath,
    message:
      error instanceof z.ZodError
        ? formatZodError(error)
        : error instanceof Error
          ? error.message
          : "Unable to parse config file.",
    severity: "error",
  };
}

function attachDiagnosticFilePath(
  diagnostics: ConfigDiagnostic[],
  filePath: string,
): ConfigDiagnostic[] {
  return diagnostics.map((diagnostic) => ({
    ...diagnostic,
    filePath: diagnostic.filePath ?? filePath,
  }));
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "<config>";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

/**
 * Patch only the UI locale selection in a JSON config file.
 */
export async function updateUiLocaleInFileConfig(
  filePath: string,
  locale: UiLocale,
): Promise<UiLocalePatchResult> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const next = patchUiLocale(parsed, locale);

    await atomicWriteJson(resolvedPath, next);
    return {
      locale,
      path: resolvedPath,
    };
  });
}

/**
 * Patch the user plugin enabled map without touching plugin installation state.
 */
export async function updatePluginEnabledInFileConfig(
  filePath: string,
  pluginId: string,
  enabled: boolean,
): Promise<PluginEnabledPatchResult> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const next = patchPluginEnabled(parsed, pluginId, enabled);

    await atomicWriteJson(resolvedPath, next);
    return {
      enabled,
      path: resolvedPath,
      pluginId,
    };
  });
}

/**
 * Mark freshly installed plugins as enabled by default, in a single atomic write.
 *
 * 设计：安装即默认启用（仅对本次安装的插件 + 其依赖闭包生效）。这里只对**用户配置里尚未显式声明**
 * 的 id 写入 `true`——若用户先前显式停用过（例如停用后重装），尊重其选择不覆盖；已是 true 的也跳过。
 * 一次性读改写，避免逐个 id 反复读写配置文件。返回真正被新置为启用的 id 列表，便于上层据此决定是否回写。
 */
export async function enablePluginsByDefaultInFileConfig(
  filePath: string,
  pluginIds: readonly string[],
): Promise<{ enabledIds: string[]; path: string }> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const plugins = isRecord(parsed.plugins) ? parsed.plugins : {};
    const enabledPlugins = isRecord(plugins.enabledPlugins) ? plugins.enabledPlugins : {};
    const enabledIds = pluginIds.filter(
      (id) => !Object.prototype.hasOwnProperty.call(enabledPlugins, id),
    );
    if (enabledIds.length === 0) {
      return { enabledIds: [], path: resolvedPath };
    }
    const next = {
      ...parsed,
      plugins: {
        ...plugins,
        enabledPlugins: {
          ...enabledPlugins,
          ...Object.fromEntries(enabledIds.map((id) => [id, true])),
        },
      },
    };
    await atomicWriteJson(resolvedPath, next);
    return { enabledIds, path: resolvedPath };
  });
}

/**
 * Patch plugin user options without touching plugin installation state.
 */
export async function updatePluginOptionsInFileConfig(
  filePath: string,
  pluginId: string,
  options: Record<string, string | number | boolean>,
  clearOptionKeys: string[] = [],
): Promise<PluginOptionsPatchResult> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const next = patchPluginOptions(parsed, pluginId, options, clearOptionKeys);

    await atomicWriteJson(resolvedPath, next);
    return {
      clearedOptionKeys: clearOptionKeys,
      options,
      path: resolvedPath,
      pluginId,
    };
  });
}

/**
 * Remove a plugin's user config footprint when it is uninstalled.
 *
 * Uninstall is a thorough teardown, so it
 * must drop both the `plugins.enabledPlugins[id]` flag and any saved
 * `plugins.options[id]`. updatePluginEnabledInFileConfig/...Options can only set
 * values; deleting the keys needs its own patch so a reinstall starts clean.
 */
export async function removePluginFromFileConfig(
  filePath: string,
  pluginId: string,
): Promise<PluginRemovePatchResult> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const { next, removedEnabled, removedOptions } = patchPluginRemoved(parsed, pluginId);

    if (removedEnabled || removedOptions) {
      await atomicWriteJson(resolvedPath, next);
    }
    return {
      path: resolvedPath,
      pluginId,
      removedEnabled,
      removedOptions,
    };
  });
}

/**
 * 只删除 Plugin 的启用覆盖并保留 options。
 *
 * Workspace“恢复继承”是配置视图操作，只应删除 Workspace 的启用覆盖，不能误删
 * 单独保存的 Workspace options 或 secret。
 */
export async function removePluginEnabledFromFileConfig(
  filePath: string,
  pluginId: string,
): Promise<{ path: string; pluginId: string; removedEnabled: boolean }> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const plugins = isRecord(parsed.plugins) ? parsed.plugins : {};
    const enabledPlugins = isRecord(plugins.enabledPlugins) ? plugins.enabledPlugins : {};
    const aliases = pluginIdAliases(pluginId);
    const removedEnabled = aliases.some((id) =>
      Object.prototype.hasOwnProperty.call(enabledPlugins, id),
    );
    if (!removedEnabled) {
      return { path: resolvedPath, pluginId, removedEnabled: false };
    }

    const nextEnabled = { ...enabledPlugins };
    for (const id of aliases) delete nextEnabled[id];
    await atomicWriteJson(resolvedPath, {
      ...parsed,
      plugins: {
        ...plugins,
        enabledPlugins: nextEnabled,
      },
    });
    return { path: resolvedPath, pluginId, removedEnabled: true };
  });
}

export interface SuppressedBuiltinPatchResult {
  path: string;
  pluginId: string;
  suppressed: boolean;
}

/**
 * Persist that a built-in (official) plugin is uninstalled, so seeding skips it
 * across restarts and app upgrades. Idempotent. Stored in user config beside
 * enabledPlugins so it survives bundle re-seeds.
 */
export async function addSuppressedBuiltinInFileConfig(
  filePath: string,
  pluginId: string,
): Promise<SuppressedBuiltinPatchResult> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const plugins = isRecord(parsed.plugins) ? parsed.plugins : {};
    const canonicalPluginId = canonicalizePluginId(pluginId);
    const aliases = pluginIdAliases(canonicalPluginId);
    const current = Array.isArray(plugins.suppressedBuiltins)
      ? (plugins.suppressedBuiltins as unknown[]).filter((v): v is string => typeof v === "string")
      : [];
    const retained = current.filter((id) => !aliases.includes(id));
    if (retained.length === current.length && current.includes(canonicalPluginId)) {
      return { path: resolvedPath, pluginId, suppressed: true };
    }
    const next = {
      ...parsed,
      plugins: { ...plugins, suppressedBuiltins: [...retained, canonicalPluginId] },
    };
    await atomicWriteJson(resolvedPath, next);
    return { path: resolvedPath, pluginId, suppressed: true };
  });
}

/**
 * Reverse of addSuppressedBuiltinInFileConfig: restore a built-in by dropping its
 * suppression marker. The seeder re-materializes it on the next resolve.
 */
export async function removeSuppressedBuiltinInFileConfig(
  filePath: string,
  pluginId: string,
): Promise<SuppressedBuiltinPatchResult> {
  const resolvedPath = resolvePath(filePath);
  // 读改写整体持跨进程锁：config.json 由 Main、Host 与 CLI 共同写入，锁外读会用旧快照覆盖他人字段。
  return withFileConfigLocked(resolvedPath, async (parsed) => {
    const plugins = isRecord(parsed.plugins) ? parsed.plugins : {};
    const aliases = pluginIdAliases(pluginId);
    const current = Array.isArray(plugins.suppressedBuiltins)
      ? (plugins.suppressedBuiltins as unknown[]).filter((v): v is string => typeof v === "string")
      : [];
    const nextSuppressedBuiltins = current.filter((id) => !aliases.includes(id));
    if (nextSuppressedBuiltins.length === current.length) {
      return { path: resolvedPath, pluginId, suppressed: false };
    }
    const next = {
      ...parsed,
      plugins: { ...plugins, suppressedBuiltins: nextSuppressedBuiltins },
    };
    await atomicWriteJson(resolvedPath, next);
    return { path: resolvedPath, pluginId, suppressed: false };
  });
}

/**
 * Get default config file path
 */
export function getDefaultConfigPath(): string {
  return join(resolvePath(DEFAULT_BASE_DIR), DEFAULT_CONFIG_FILE);
}

/**
 * Check if config file exists at default location
 */
export function hasDefaultConfigFile(): boolean {
  return existsSync(getDefaultConfigPath());
}
