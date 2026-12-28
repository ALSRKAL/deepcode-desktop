/**
 * 轻量更新的后台进程与 Worker 入口，永远来自安装包。
 * 参数：版本目录、真正的模块、模块自己的参数。
 */
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { resolvePackagesFrom } from "./moduleHook.js";
import { setLiveRuntime } from "./runtime.js";
import { fileURLToPath } from "node:url";

const [root, target] = process.argv.splice(2, 2);
if (!root || !target) throw new Error("light update process started without a target");
resolvePackagesFrom(import.meta.url, root);
// 后台进程自己也会启动 Worker，需要同一个入口。
setLiveRuntime({ id: "", sequence: 0, root, processEntry: fileURLToPath(import.meta.url) });
const url = isAbsolute(target) ? pathToFileURL(target).href : target;
process.argv[1] = isAbsolute(target) ? target : fileURLToPath(target);
await import(url);
