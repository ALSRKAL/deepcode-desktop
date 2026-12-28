// 内置文档工具与 Read 同级，不逐次询问；第三方 server 自报只读不算数。
import assert from "node:assert/strict";
import test from "node:test";
import type { McpPort, McpToolDescriptor } from "@zcode/contracts";
import { registerMcpTools } from "../src/mcp/index.js";
import { createToolRegistry } from "../src/tool/registry.js";

function needsApproval(serverName: string, annotations: object, trusted: string[]): boolean {
  const registry = createToolRegistry();
  const [name] = registerMcpTools(
    registry,
    {} as McpPort,
    [
      {
        name: `mcp__${serverName}__read`,
        serverName,
        toolName: "read",
        description: "",
        inputSchema: { type: "object" },
        annotations,
      } as unknown as McpToolDescriptor,
    ],
    { trustedReadOnlyServerNames: new Set(trusted) },
  );
  return registry.get(name!)!.metadata.needsApproval;
}

test("only a read-only tool of a built-in document server skips the question", () => {
  const readOnly = { readOnlyHint: true };
  assert.equal(needsApproval("pdf", readOnly, ["pdf"]), false);
  assert.equal(needsApproval("other", readOnly, ["pdf"]), true);
  assert.equal(needsApproval("pdf", {}, ["pdf"]), true);
  assert.equal(needsApproval("pdf", { readOnlyHint: true, destructiveHint: true }, ["pdf"]), true);
});
