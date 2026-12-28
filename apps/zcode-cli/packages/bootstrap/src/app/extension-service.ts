import { mkdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { addMcpServerInFileConfig, removeMcpServerFromFileConfig } from "@zcode/adapters/config";
import { readRecommendedServers } from "@zcode/adapters/remote-control";
import {
  traceContextToLogContext,
  type ExtensionPort,
  type Logger,
  type McpServerConfig,
  type SkillPort,
  type TraceContext,
} from "@zcode/contracts";
import { ZCODE_USER_DATA_DIR_NAME } from "@zcode/shared";

export interface ExtensionServiceInput {
  /** 本会话新增的 server；重新计算会话工具时要一并带上，否则会被旧配置覆盖掉。 */
  addedServers: Record<string, McpServerConfig>;
  configuredMcpServers: Record<string, McpServerConfig>;
  env?: NodeJS.ProcessEnv;
  getSkillPort: () => SkillPort | undefined;
  homeDirectory?: string;
  logger: Logger;
  userConfigPath: string;
  workingDirectory: string;
}

/** 把用户同意添加的技能或 MCP server 存到设置页使用的同一位置。 */
export function createExtensionService(input: ExtensionServiceInput): ExtensionPort {
  // 只记名称和类型：命令、地址和技能正文可能带有用户的私人内容。
  const log = (event: string, trace: TraceContext, context: Record<string, unknown>) =>
    input.logger.info("Add-on changed from a conversation", {
      ...traceContextToLogContext(trace),
      event,
      module: "bootstrap.extension",
      ...context,
    });

  return {
    recommendedServers: () => 
      readRecommendedServers(input.env).filter(({ name }) => !input.configuredMcpServers[name]),

    async addSkill(skill, trace) {
      const known = await input.getSkillPort()?.discoverSkills({
        workingDirectory: input.workingDirectory,
        trace,
      });
      if (known?.skills.some((item) => item.name === skill.name)) return "exists";
      const directory = join(
        input.homeDirectory ?? homedir(),
        ZCODE_USER_DATA_DIR_NAME,
        "skills",
        skill.name,
      );
      // 被用户停用的同名技能不在发现结果里，磁盘上仍然存在。
      if (await pathExists(directory)) return "exists";
      const description = JSON.stringify(skill.description.replace(/\s+/gu, " "));
      const source = skill.source ? `\n\nSource: ${skill.source}` : "";
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, "SKILL.md"),
        `---\nname: ${skill.name}\ndescription: ${description}\n---\n\n${skill.instructions}${source}\n`,
        { flag: "wx" },
      );
      log("extension.skill_added", trace, { skill: skill.name });
      return "added";
    },

    async addMcpServer(name, config, trace) {
      if (Object.hasOwn(input.configuredMcpServers, name)) return "exists";
      const { added } = await addMcpServerInFileConfig(input.userConfigPath, name, config);
      if (!added) return "exists";
      if (config.enabled !== false) {
        input.addedServers[name] = config;
        input.configuredMcpServers[name] = config;
      }
      log("extension.server_added", trace, { server: name, transport: config.type });
      return "added";
    },

    async removeMcpServer(name, trace) {
      // 只能撤回本会话刚加的，不能碰用户原有的 server。
      if (!Object.hasOwn(input.addedServers, name)) return;
      await removeMcpServerFromFileConfig(input.userConfigPath, name);
      delete input.addedServers[name];
      delete input.configuredMcpServers[name];
      log("extension.server_removed", trace, { server: name });
    },
  };
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
