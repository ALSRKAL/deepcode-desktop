/**
 * 安装包里的 cua-driver 只随 Agent 分发（`resources/glm/...`），桌面主进程和 host 的
 * node_modules 中没有它。
 *
 * 修复：主进程直接 `import("@trycua/cua-driver/electron")` 在开发环境可用，在安装包里必然失败，
 * 于是 macOS 设置页既读不到权限状态，也弹不出系统授权窗口。解析不到包时改用随包的那一份。
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const PACKAGED_DRIVER = [
  "glm/packages/node-repl-host/dist/mcp/node_modules",
  "@trycua/cua-driver/dist",
].join("/");

/** 主进程有 `resourcesPath`；以 Node 模式运行的子进程没有，从应用包内的可执行文件路径推出。 */
export function packagedResourcesPath({
  resourcesPath = process.resourcesPath,
  execPath = process.execPath,
} = {}) {
  if (resourcesPath) return resourcesPath;
  const bundle = /^(.*?\.app\/Contents)\//u.exec(execPath)?.[1];
  return bundle && join(bundle, "Resources");
}

/**
 * @param {() => Promise<object>} load 按包名导入（静态写在调用处，打包器才能识别为外部依赖）
 * @param {"index" | "electron"} entry
 */
export async function loadCuaDriverEntry(load, entry, options = {}) {
  try {
    return await load();
  } catch {
    const resources = packagedResourcesPath(options);
    if (!resources) return undefined;
    const file = pathToFileURL(join(resources, PACKAGED_DRIVER, `${entry}.js`)).href;
    try {
      return await import(/* @vite-ignore */ file);
    } catch {
      return undefined;
    }
  }
}
