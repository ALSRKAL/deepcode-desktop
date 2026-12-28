import Module, { registerHooks } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LIVE_APP_DIR } from "./package.js";

/** 相对路径、绝对路径和带协议的都不动；`electron` 由 Electron 自己解析。 */
const NOT_A_PACKAGE = /^(\.{1,2}([\\/]|$)|[\\/]|[a-zA-Z][a-zA-Z0-9+.-]*:|#|electron$|electron\/)/;

type CommonJsModule = NodeJS.Module & { paths: string[] };
interface CommonJsLoader {
  new (id: string): CommonJsModule;
  _nodeModulePaths(from: string): string[];
  _resolveFilename(
    request: string,
    parent: NodeJS.Module | undefined,
    ...rest: unknown[]
  ): string;
}

/** 版本目录里没有 node_modules：其中的代码要的包一律从安装包里解析。 */
export function resolvePackagesFrom(installedFile: string, root: string): void {
  const insidePath = join(root, LIVE_APP_DIR) + sep;
  const inside = pathToFileURL(insidePath).href;
  registerHooks({
    resolve(specifier, context, next) {
      return context.parentURL?.startsWith(inside) && !NOT_A_PACKAGE.test(specifier)
        ? next(specifier, { ...context, parentURL: installedFile })
        : next(specifier, context);
    },
  });

  // registerHooks 不经手 `require.resolve()`（Electron 41 / Node 24 实测），而终端和网页快照
  // 都靠它按位置找 node-pty、playwright-core 的文件；不补这里，它们在轻量更新里必然失败。
  const loader = Module as unknown as CommonJsLoader;
  const installedPath = fileURLToPath(installedFile);
  const installed = new loader(installedPath);
  installed.filename = installedPath;
  installed.paths = loader._nodeModulePaths(dirname(installedPath));
  const original = loader._resolveFilename;
  loader._resolveFilename = function resolveFilename(request, parent, ...rest) {
    const redirect = parent?.filename?.startsWith(insidePath) && !NOT_A_PACKAGE.test(request);
    return original.call(this, request, redirect ? installed : parent, ...rest);
  };
}
