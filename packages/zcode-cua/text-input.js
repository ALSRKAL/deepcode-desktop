/**
 * 文字输入：把「把这段文字放进窗口」变成各平台真正可靠的做法。
 *
 * Linux 上 cua-driver 的 type_text 走 AT-SPI InsertText，它传的是字符数，而 GTK 按字节数理解：
 * 阿拉伯文等多字节文字会被截掉一半；它也不会替换已选中的内容。经剪贴板粘贴两者都正确，
 * 因此 Linux 以粘贴为主，并把用户原来的剪贴板文字放回去。
 */

/** 终端里 ctrl+v 不是粘贴；终端只做直接输入。 */
const TERMINAL_APP =
  /(?:^|[^a-z])(?:x?term|xterm|uxterm|rxvt|urxvt|konsole|kitty|alacritty|tilix|terminator|wezterm(?:-gui)?|ghostty|foot|guake|yakuake|terminology|iterm2?|warp|hyper|tabby|cmd|powershell|pwsh|conhost|windowsterminal|terminal)(?:$|[^a-z])|terminal/iu;

export function isTerminalAppName(name) {
  return typeof name === "string" && TERMINAL_APP.test(name);
}

/** 应用读取剪贴板是异步的；太早放回旧内容，应用粘贴到的就是旧内容。 */
const PASTE_SETTLE_MS = 350;
const TEXT_CLIPBOARD_TYPE =
  /^(?:UTF8_STRING|STRING|TEXT|COMPOUND_TEXT|TARGETS|TIMESTAMP|MULTIPLE|SAVE_TARGETS|text\/plain.*|public\.utf8-plain-text|public\.utf16.*|CF_(?:UNICODE|OEM)?TEXT|CF_LOCALE)$/iu;

const isAscii = (text) => /^[\t\n\r\x20-\x7e]*$/u.test(text);

function parse(raw) {
  try {
    return JSON.parse(raw?.structuredJson ?? "");
  } catch {
    return undefined;
  }
}

export function createTextInput({ platform, env = {}, callDriver, sleep }) {
  const modifier = platform === "darwin" ? "cmd" : "ctrl";
  const wayland = env.XDG_SESSION_TYPE === "wayland" || Boolean(env.WAYLAND_DISPLAY);

  /** 空剪贴板与读不到都按「没有可保留的内容」处理；含非文字内容时标记出来。 */
  async function readClipboard(signal) {
    try {
      const raw = await callDriver("clipboard_read", { include_text: true }, signal);
      const value = raw?.isError ? undefined : parse(raw);
      const types = Array.isArray(value?.types) ? value.types : [];
      return {
        text: typeof value?.text === "string" ? value.text : undefined,
        rich: types.some((type) => !TEXT_CLIPBOARD_TYPE.test(String(type))),
      };
    } catch {
      return { text: undefined, rich: false };
    }
  }

  /**
   * 粘贴并放回用户原来的文字。`press` 由调用方提供，快捷键因此仍走统一的前台回退与投递判定。
   */
  async function paste({ text, press, signal, previous }) {
    const before = previous ?? (await readClipboard(signal));
    const write = await callDriver("clipboard_write", { text }, signal);
    if (write?.isError) return { written: false, failure: write };
    try {
      const result = await press([modifier, "v"]);
      await sleep(PASTE_SETTLE_MS);
      return { written: true, result };
    } finally {
      // 取消也要放回：用户的剪贴板不属于这次操作，因此不传 signal。
      if (before.text !== undefined) {
        await callDriver("clipboard_write", { text: before.text }).catch(() => undefined);
      }
    }
  }

  /** 这段文字是否应当粘贴而不是直接输入。 */
  function prefersPaste({ text, appName }) {
    if (platform !== "linux" || isTerminalAppName(appName)) return false;
    // Wayland 的按键要经系统门户授权，AT-SPI 不用；ASCII 直接输入没有截断问题。
    return !(wayland && isAscii(text));
  }

  return { modifier, paste, prefersPaste, readClipboard, canTypeDirectly: isAscii };
}
