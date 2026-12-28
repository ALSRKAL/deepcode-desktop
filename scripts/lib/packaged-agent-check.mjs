/**
 * Checks the agent inside the real app, on every system: add-ons saved where Settings saves
 * them must reach the model, the shipped tool servers must start, and tool calls must run.
 * The model is a scripted local server; nothing leaves the computer.
 */
import { once } from "node:events";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { sendPrompt } from "./zcode-cli-rust-desktop-app.mjs";
import { contentText, prepareHome } from "./zcode-cli-rust-interop-fixture.mjs";

const DONE = "SMOKE-DONE";
/** Tool servers that ship with the app and need no set-up on any system. */
const SHIPPED_TOOLS = [
  "mcp__plugin_pdf_pdf__",
  "mcp__plugin_documents_documents__",
  "mcp__plugin_presentations_presentations__",
  "mcp__node_repl__",
];
const OWN_TOOLS = ["TurnOnTool", "AddExtension", "Skill", "Bash"];
const PING_TOOL = "mcp__smoke__ping";

const MCP_SERVER = `
const { createInterface } = require("node:readline");
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === "initialize") reply(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "smoke", version: "1" } });
  else if (method === "tools/list") reply(id, { tools: [{ name: "ping", description: "Answers pong", inputSchema: { type: "object", properties: {} } }] });
  else if (method === "tools/call") reply(id, { content: [{ type: "text", text: "pong-from-server" }] });
  else reply(id, {});
});
`;

const toolNames = (request) => (request.tools ?? []).map((tool) => tool.function.name);
const isReady = (request) => {
  const names = toolNames(request);
  return [PING_TOOL, ...SHIPPED_TOOLS].every((prefix) =>
    names.some((name) => name.startsWith(prefix)),
  );
};

/** Tool calls the scripted model makes, in order, each with the text its result must contain. */
const CALLS = [
  { name: PING_TOOL, args: {}, expected: "pong-from-server" },
  { name: "Skill", args: { skill: "smoke-skill" }, expected: "SMOKE-SKILL-BODY" },
  {
    name: "Bash",
    args: { command: "echo shell-$((40 + 2))", description: "Smoke check" },
    expected: "shell-42",
  },
];

async function startScriptedModel() {
  const requests = [];
  let nextCall = 0;
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const parsed = JSON.parse(body || "{}");
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (delta, finish) => {
      const chunk = (choice) =>
        `data: ${JSON.stringify({ choices: [{ index: 0, ...choice }] })}\n\n`;
      response.end(
        `${chunk({ delta })}${chunk({ delta: {}, finish_reason: finish })}data: [DONE]\n\n`,
      );
    };
    // Requests without tools only name the conversation.
    if (!parsed.tools?.length) return send({ content: "Smoke" }, "stop");
    requests.push(parsed);
    const call = CALLS[nextCall];
    // Tool servers may still be starting: answer, and let the next prompt look again.
    if (!call || !isReady(parsed)) return send({ content: DONE }, "stop");
    nextCall += 1;
    const { name, args } = call;
    const toolCall = { name, arguments: JSON.stringify(args) };
    send(
      { tool_calls: [{ index: 0, id: `call_${nextCall}`, type: "function", function: toolCall }] },
      "tool_calls",
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    requests,
    /** Plays the same script again, for a second app start. */
    restart: () => {
      requests.length = 0;
      nextCall = 0;
    },
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** Saves one skill, one tool server and the local model the way Settings does. */
export async function prepareAgentCheck({ root, home, dataBase }) {
  const model = await startScriptedModel();
  const workspace = join(root, "agent-workspace");
  const serverPath = join(root, "smoke-mcp.cjs");
  const skillDir = join(home, ".deepcode", "skills", "smoke-skill");
  const cliDir = join(home, ".deepcode", "cli");
  const providerDir = join(dataBase, ".deepcode", "v2");
  for (const dir of [workspace, skillDir, cliDir, providerDir])
    await mkdir(dir, { recursive: true });
  await writeFile(serverPath, MCP_SERVER);
  await writeFile(
    join(skillDir, "SKILL.md"),
    "---\nname: smoke-skill\ndescription: Marker skill for the smoke check\n---\n\nSMOKE-SKILL-BODY\n",
  );
  const server = { type: "stdio", command: process.execPath, args: [serverPath], enabled: true };
  await writeFile(
    join(cliDir, "config.json"),
    JSON.stringify({ mcp: { servers: { smoke: server } } }),
  );
  const fixture = await prepareHome(join(root, "agent-fixture"), model.baseUrl);
  const providerFile = join(providerDir, "provider_config.json");
  await copyFile(fixture.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE, providerFile);
  return {
    model,
    workspace,
    env: { ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: providerFile },
  };
}

/** Sends prompts until every tool call ran; returns one entry per check. */
export async function runAgentCheck(page, model, { timeoutMs = 180_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  const results = () =>
    (model.requests.at(-1)?.messages ?? [])
      .filter((message) => message.role === "tool")
      .map((message) => contentText(message.content));
  const allow = page.locator('[data-permission-option-kind="allowOnce"]').first();
  const answered = () => page.getByText(DONE).count();
  while (Date.now() < deadline && results().length < CALLS.length) {
    const before = await answered();
    await sendPrompt(page, "smoke");
    while (Date.now() < deadline && (await answered()) <= before) {
      // The first click selects the option, the second confirms it.
      if ((await allow.count()) > 0) await allow.click({ timeout: 2_000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(1_000);
  }
  const last = model.requests.at(-1);
  const names = last ? toolNames(last) : [];
  const text = JSON.stringify(last?.messages ?? []);
  const missing = [...OWN_TOOLS, ...SHIPPED_TOOLS].filter(
    (prefix) => !names.some((name) => name.startsWith(prefix)),
  );
  const checks = {
    "agent.settingsSkill": [text.includes("smoke-skill"), "skill saved in Settings is listed"],
    "agent.settingsServer": [names.includes(PING_TOOL), "tool server saved in Settings connected"],
    "agent.shippedTools": [missing.length === 0, missing.length ? { missing } : "all present"],
  };
  for (const call of CALLS) {
    const result = results().find((entry) => entry.includes(call.expected));
    checks[`agent.call.${call.name}`] = [
      result !== undefined,
      result === undefined ? { results: results().map((entry) => entry.slice(0, 300)) } : "ran",
    ];
  }
  return checks;
}
