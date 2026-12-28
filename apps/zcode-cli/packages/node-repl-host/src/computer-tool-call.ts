import type { Tool } from "@modelcontextprotocol/server";
import { type NodeReplRequestMeta } from "@zcode/core/repl";
import { ZCODE_MCP_NODE_REPL_CUA_APP_META_KEY } from "@zcode/contracts/mcp";
import {
  COMPUTER_TOOL_SHORT_NAME,
  computerToolInputSchema,
  parseComputerToolInput,
  type ComputerToolInput,
} from "@zcode/shared/computer-tool";
import type { ComputerUseRuntime, ComputerUseRuntimeContext } from "@zcode/zcode-cua";
import { z } from "zod";
import { ComputerDesk } from "./computer-tool-desk.js";
import { ComputerToolSession } from "./computer-tool.js";
import { CUA_UNAVAILABLE_IN_SUBAGENT_MESSAGE, cuaRequestContext } from "./cua-bridge.js";
import { COMPUTER_TOOL_DESCRIPTION } from "./tool-contract.js";

const computerToolJsonSchema = (() => {
  const { $schema: _schema, ...schema } = z.toJSONSchema(computerToolInputSchema, { io: "input" });
  return { ...schema, required: ["action", "title"] } as Tool["inputSchema"];
})();

export const computerTool: Tool = {
  name: COMPUTER_TOOL_SHORT_NAME,
  description: COMPUTER_TOOL_DESCRIPTION,
  inputSchema: computerToolJsonSchema,
  // 与 `browser` 相同：被延迟加载时模型不知道自己能操作桌面。
  _meta: { "anthropic/alwaysLoad": true },
};
const COMPUTER_TOOL_TIMEOUT_MS = 60_000;

/**
 * 所有会话的 `computer` 调用。桌面只有一个：不同会话同时操作会互相抢焦点，因此逐个执行；
 * 一次调用失败不影响排在后面的调用。
 */
export function createComputerToolCalls(runtime: ComputerUseRuntime) {
  const sessions = new Map<string, ComputerToolSession>();
  const disposed = new AbortController();
  let previous: Promise<unknown> = Promise.resolve();
  return {
    dispose(): void {
      disposed.abort();
      sessions.clear();
    },
    async handle(call: {
      input: unknown;
      requestMeta: NodeReplRequestMeta;
      sessionKey: string;
      signal: AbortSignal;
    }) {
      const action = parseComputerToolInput(call.input);
      if (!action) return computerToolError(describeComputerInputProblem(call.input));
      const run = () => {
        const session = sessions.get(call.sessionKey) ?? new ComputerToolSession();
        sessions.set(call.sessionKey, session);
        return executeComputerTool({
          action,
          requestMeta: call.requestMeta,
          runtime,
          session,
          signal: AbortSignal.any([
            call.signal,
            disposed.signal,
            AbortSignal.timeout(COMPUTER_TOOL_TIMEOUT_MS),
          ]),
        });
      };
      const result = previous.then(run);
      previous = result.catch(() => undefined);
      return await result;
    },
  };
}

/** 不执行模型写的代码，因此直接调用引擎，不经过一次性 Worker。 */
export async function executeComputerTool(input: {
  action: ComputerToolInput;
  requestMeta: NodeReplRequestMeta;
  runtime: ComputerUseRuntime;
  session: ComputerToolSession;
  signal: AbortSignal;
}) {
  if (input.requestMeta.runtime_scope === "subagent") {
    return computerToolError(CUA_UNAVAILABLE_IN_SUBAGENT_MESSAGE);
  }
  const desk = new ComputerDesk(
    input.runtime,
    cuaRequestContext(input.requestMeta) as unknown as ComputerUseRuntimeContext,
    input.signal,
    input.session.knownApps,
  );
  try {
    const output = await input.session.run(desk, input.action);
    return {
      // 部分网关只识别开头连续的图片块，所以图片必须排在文字前面（见 result.ts）。
      content: [
        ...(output.image ? [{ type: "image" as const, ...output.image }] : []),
        { type: "text" as const, text: output.text },
      ],
      ...(output.isError ? { isError: true } : {}),
      _meta: {
        ...(output.image ? { "zcode/nodeReplEmittedImage": true } : {}),
        ...(output.app ? { [ZCODE_MCP_NODE_REPL_CUA_APP_META_KEY]: output.app } : {}),
      },
    };
  } catch (error) {
    if (input.signal.aborted) {
      return computerToolError(
        "This step did not finish in time. It may have been done partly: use read before repeating it.",
      );
    }
    return computerToolError(error instanceof Error ? error.message : String(error));
  }
}

function describeComputerInputProblem(raw: unknown): string {
  const issue = computerToolInputSchema.safeParse(raw ?? {}).error?.issues[0];
  const field = issue?.path.join(".");
  return `computer: ${field ? `${field}: ` : ""}${issue?.message ?? "invalid arguments"}`;
}

function computerToolError(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}
