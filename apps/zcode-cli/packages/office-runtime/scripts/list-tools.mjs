import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

/** 启动已构建的插件 server，返回它在 tools/list 里公布的工具。 */
export async function listServerTools(pluginRoot, timeoutMs = 60_000) {
  const entry = pathToFileURL(join(pluginRoot, "dist", "server.mjs")).href;
  const child = spawn(
    process.execPath,
    ["--input-type=module", "-e", `await (await import(${JSON.stringify(entry)})).main();`],
    {
      cwd: pluginRoot,
      env: { ...process.env, ZCODE_WORKSPACE_ROOT: pluginRoot },
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("The plugin server did not answer")), timeoutMs);
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error(`The plugin server exited with ${code}`)));
      createInterface({ input: child.stdout }).on("line", (line) => {
        const message = JSON.parse(line);
        if (message.error) reject(new Error(message.error.message));
        else if (message.id === 1) {
          send({ method: "notifications/initialized" });
          send({ id: 2, method: "tools/list", params: {} });
        } else if (message.id === 2) {
          const tools = message.result?.tools;
          if (Array.isArray(tools) && tools.length > 0) resolve(tools);
          else reject(new Error("The plugin server lists no tools"));
        }
      });
      send({
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "zcode-office-build", version: "1" },
        },
      });
    });
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}
