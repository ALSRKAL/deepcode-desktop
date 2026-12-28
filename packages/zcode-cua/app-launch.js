import { spawn as nodeSpawn } from "node:child_process";
import { homedir } from "node:os";

/**
 * 启动应用。
 *
 * Linux 上 cua-driver 的 launch_app 会关闭子进程的标准输入输出：应用随后打开的显示连接
 * 恰好占用 2 号描述符，第一条警告写进去就破坏了连接，应用立刻退出（GNOME 计算器必现）。
 * 因此 Linux 自己启动，并把标准输入输出接到 /dev/null。
 *
 * 宿主以 ELECTRON_RUN_AS_NODE=1 运行；被启动的 Electron 应用（如 VS Code）若继承它，
 * 会当作 Node 执行而打不开窗口，所以各平台都不能把宿主自己的变量传下去。
 */
const HOST_VARIABLE =
  /^(?:ELECTRON_|ZCODE_|DEEPCODE_|NODE_|npm_|APPDIR$|APPIMAGE$|ARGV0$|OWD$|CHROME_DESKTOP$|LD_LIBRARY_PATH$|LD_PRELOAD$)/iu;

/** gtk-launch 找不到应用时很快就以非零码退出；超过这个时间即视为已启动。 */
const LAUNCHER_FAILURE_WINDOW_MS = 1_500;

export function launchEnvironment(env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !HOST_VARIABLE.test(name)));
}

/** 登记项里的命令只含程序和固定参数；按引号切分，不经过 shell。 */
export function splitCommand(command) {
  return [...command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/gu)].map(
    (match) => match[1] ?? match[2] ?? match[3],
  );
}

/**
 * 各平台 launch_app 接受的字段不同（macOS 只认 bundle_id / name），多传一个就整体拒绝；
 * 以驱动自己声明的字段为准，不在这里猜测。
 */
async function supportedArguments(args, listTools) {
  try {
    const declared = JSON.parse(await listTools());
    const tools = declared.tools ?? declared;
    const known = tools.find((tool) => tool.name === "launch_app")?.inputSchema?.properties;
    if (!known) return args;
    const { name, ...exact } = Object.fromEntries(
      Object.entries(args).filter(([key, value]) => value !== undefined && key in known),
    );
    // 名字可能对应多个应用；有确切标识时不用它。
    return Object.keys(exact).length > 0 || name === undefined ? exact : { name };
  } catch {
    return args;
  }
}

const WINDOWS_PROGRAM = /^[a-z]:\\.+\.exe$/iu;

export function createAppLauncher({ platform, env, callDriver, listTools, spawn = nodeSpawn }) {
  function start(command, args) {
    return new Promise((resolve) => {
      const child = spawn(command, args, {
        cwd: homedir(),
        detached: true,
        env: launchEnvironment(env),
        stdio: "ignore",
      });
      const timer = setTimeout(() => finish(true), LAUNCHER_FAILURE_WINDOW_MS);
      const finish = (started) => {
        clearTimeout(timer);
        child.removeAllListeners();
        child.on("error", () => undefined);
        child.unref();
        resolve(started);
      };
      child.once("error", () => finish(false));
      child.once("exit", (code) => finish(code === 0));
    });
  }

  async function launchOnLinux({ launch_path: launchPath, bundle_id: desktopId }) {
    // 优先按桌面登记项启动：DBus 激活、工作目录与字段代码都由系统工具处理。
    if (desktopId && (await start("gtk-launch", [desktopId]))) return true;
    const [command, ...args] = splitCommand(launchPath ?? "");
    return command ? await start(command, args) : false;
  }

  async function launchWithDriver(args, signal) {
    // 驱动在本进程内创建子进程，只能在启动的瞬间从真实环境里移除。
    const hidden = Object.keys(process.env).filter((name) => /^ELECTRON_/iu.test(name));
    const saved = hidden.map((name) => [name, process.env[name]]);
    for (const name of hidden) delete process.env[name];
    try {
      return await callDriver("launch_app", await supportedArguments(args, listTools), signal);
    } finally {
      for (const [name, value] of saved) process.env[name] = value;
    }
  }

  return async function launchApp(args, signal) {
    if (platform !== "linux") {
      const result = await launchWithDriver(args, signal);
      const program = args.launch_path ?? "";
      const canStartDirectly = platform === "win32" && WINDOWS_PROGRAM.test(program);
      if (!result?.isError || !canStartDirectly || !(await start(program, []))) return result;
      return { isError: false, text: `Started ${program}.`, structuredJson: "{}" };
    }
    const started = await launchOnLinux(args);
    const name = args.name ?? args.launch_path ?? args.bundle_id ?? "the app";
    return started
      ? { isError: false, text: `Started ${name}.`, structuredJson: "{}" }
      : { isError: true, text: `Could not start ${name}.`, structuredJson: "{}" };
  };
}
