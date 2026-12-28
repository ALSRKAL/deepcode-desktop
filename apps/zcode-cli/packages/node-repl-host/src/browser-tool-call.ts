import type { Tool } from "@modelcontextprotocol/server";
import {
  BROWSER_TOOL_SHORT_NAME,
  browserToolInputSchema,
  type BrowserToolInput,
} from "@zcode/shared/browser-tool";
import { NODE_REPL_BROWSER_BROKER_SOCKET_ENV } from "@zcode/shared/node-repl-browser-broker";
import { NodeReplSession, type NodeReplRequestMeta } from "@zcode/core/repl";
import { z } from "zod";
import { createBrowserBridgeGlobals, type ActiveNodeReplCall } from "./browser-bridge.js";
import { resolveBrowserToolUrl } from "./browser-tool-url.js";
import { runBrowserToolAction } from "./browser-tool.js";
import type { ProjectFileSites } from "./project-file-site.js";
import { toMcpRunResult } from "./result.js";
import { readNodeReplBrowserRuntimeBridge } from "./runtime-bridge.js";
import { BROWSER_TOOL_DESCRIPTION } from "./tool-contract.js";

const browserToolJsonSchema = (() => {
  const { $schema: _schema, ...schema } = z.toJSONSchema(browserToolInputSchema, { io: "input" });
  // 界面用 title 说明这一步，所以对模型必填；宿主自己不依赖它。
  return { ...schema, required: ["action", "title"] } as Tool["inputSchema"];
})();
export const browserTool: Tool = {
  name: BROWSER_TOOL_SHORT_NAME,
  description: BROWSER_TOOL_DESCRIPTION,
  inputSchema: browserToolJsonSchema,
  // 工具清单很长时 MCP 工具会被延迟加载；这个工具必须一直可见，否则模型不知道自己有浏览器。
  _meta: { "anthropic/alwaysLoad": true },
};
export const BROWSER_TOOL_TIMEOUT_MS = 90_000;

/** 只有 Browser Use 启用且接上了浏览器时才提供；只启用 Computer Use 时不出现。 */
export function isBrowserToolAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.ZCODE_PLUGIN_ROOT?.trim() && env[NODE_REPL_BROWSER_BROKER_SOCKET_ENV]?.trim(),
  );
}

/**
 * `browser` 是宿主自己的代码，不执行模型写的 JavaScript，所以不需要一次性 Worker；
 * 仍借用 NodeReplSession 收集截图来源与页面 meta，让结果和 `js` 走完全相同的后续链路。
 */
export async function executeBrowserTool(input: {
  action: BrowserToolInput;
  documentationRoot: string;
  lastSeenUrl: string | undefined;
  requestMeta: NodeReplRequestMeta;
  sites: ProjectFileSites;
  signal: AbortSignal;
}) {
  const generation = 1;
  const activeCall: ActiveNodeReplCall = {
    generation,
    requestMeta: input.requestMeta,
    signal: input.signal,
  };
  let session: NodeReplSession;
  const bridge = readNodeReplBrowserRuntimeBridge(
    createBrowserBridgeGlobals({
      documentationRoot: input.documentationRoot,
      generation,
      getActiveCall: () => activeCall,
      session: () => session,
    }),
  );
  let problem: string | undefined;
  session = new NodeReplSession({
    injectedGlobals: {
      runBrowserAction: async (): Promise<{ text: string; image?: Uint8Array } | undefined> => {
        try {
          const action =
            input.action.action === "open"
              ? {
                  ...input.action,
                  url: await resolveBrowserToolUrl({
                    raw: input.action.url,
                    workspacePath: stringOrUndefined(input.requestMeta.workspace_path),
                    remote: Boolean(stringOrUndefined(input.requestMeta.remote_session_id)),
                    sites: input.sites,
                    signal: input.signal,
                  }),
                }
              : input.action;
          return await runBrowserToolAction(action, bridge, input.lastSeenUrl);
        } catch (error) {
          problem = error instanceof Error ? error.message : String(error);
          return undefined;
        }
      },
    },
    restrictProcess: true,
  });
  try {
    const run = await session.run(
      "{ const done = await runBrowserAction(); if (done) { if (done.image) nodeRepl.emitImage(done.image); nodeRepl.write(done.text); } }",
      { requestMeta: input.requestMeta, signal: input.signal },
    );
    const stopped = run.error && ["AbortError", "TimeoutError"].includes(run.error.name);
    if (stopped) problem = "The browser did not finish this step in time.";
    return toMcpRunResult(
      problem === undefined
        ? { ...run, result: undefined }
        : { ...run, result: undefined, error: { name: "BrowserError", message: problem } },
    );
  } finally {
    session.dispose();
  }
}

export function rememberPageUrl(
  pages: Map<string, string>,
  sessionKey: string,
  meta: Record<string, unknown> | undefined,
): void {
  if (meta?.["zcode/browserUse"] !== true) return;
  const url = (meta.browser_use as { url?: unknown } | undefined)?.url;
  if (typeof url === "string" && url) pages.set(sessionKey, url);
  else pages.delete(sessionKey);
}

export function describeBrowserInputProblem(raw: unknown): string {
  const issue = browserToolInputSchema.safeParse(raw ?? {}).error?.issues[0];
  const field = issue?.path.join(".");
  return `browser: ${field ? `${field}: ` : ""}${issue?.message ?? "invalid arguments"}`;
}

export function toolError(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

