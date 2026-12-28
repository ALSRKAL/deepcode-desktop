import { ComputerStepError } from "./computer-tool-desk.js";

const KEY_NAMES: Readonly<Record<string, string>> = {
  enter: "return",
  esc: "escape",
  del: "delete",
  spacebar: "space",
  pgup: "pageup",
  page_up: "pageup",
  prior: "pageup",
  pgdn: "pagedown",
  page_down: "pagedown",
  next: "pagedown",
  arrowup: "up",
  arrowdown: "down",
  arrowleft: "left",
  arrowright: "right",
  control: "ctrl",
  control_l: "ctrl",
  option: "alt",
  opt: "alt",
};
const SYSTEM_KEY_NAMES = new Set(["cmd", "command", "meta", "super", "super_l", "win", "windows"]);
const MODIFIERS = new Set(["ctrl", "alt", "shift", "cmd", "fn"]);

/**
 * 只作用于系统、而不是被批准的那个应用的快捷键：切换应用、打开启动器、锁屏等。
 * 用户批准的是一个应用，不能借快捷键离开它。
 */
const SYSTEM_SHORTCUTS: Readonly<Record<string, readonly RegExp[]>> = {
  darwin: [/^cmd\+(?:tab|space|`)$/u, /^alt\+cmd\+(?:escape|space)$/u, /^cmd\+ctrl\+q$/u, /^cmd\+shift\+q$/u],
  other: [/(?:^|\+)cmd(?:\+|$)/u, /^alt\+(?:tab|f2|space|escape)$/u, /^alt\+shift\+tab$/u, /^alt\+ctrl\+/u, /^ctrl\+escape$/u, /^ctrl\+shift\+escape$/u],
};

/** 把模型常用的键名写法统一成引擎认识的写法，并拒绝系统级快捷键。 */
export function toEngineChord(key: string, platform: string): string {
  const mac = platform === "darwin";
  // "ctrl++" 的最后一个加号是按键本身。
  const parts = key.trim().replace(/\+\+$/u, "+plus").split("+").map((part) => part.trim()).filter(Boolean);
  const names = parts.map((part) => {
    const lower = part.toLowerCase();
    if (SYSTEM_KEY_NAMES.has(lower)) return "cmd";
    return KEY_NAMES[lower] ?? lower;
  });
  const main = names.at(-1);
  if (!main) throw new ComputerStepError("press needs a key.");
  const modifiers = names.slice(0, -1);
  const unknown = modifiers.find((name) => !MODIFIERS.has(name));
  if (unknown) throw new ComputerStepError(`"${key}" is not a shortcut: press one key, with modifiers before it.`);
  const canonical = [...new Set(modifiers)].sort().concat(main).join("+");
  if (SYSTEM_SHORTCUTS[mac ? "darwin" : "other"]!.some((pattern) => pattern.test(canonical))) {
    throw new ComputerStepError(`"${key}" is a system shortcut that leaves the app. Use open to switch apps.`);
  }
  return [...new Set(modifiers), main].join("+");
}
