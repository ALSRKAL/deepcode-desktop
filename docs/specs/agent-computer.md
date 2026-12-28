# Agent computer tool

Status: implemented 2026-12-28. Sibling of [agent-browser.md](agent-browser.md).

## Problem

Computer Use shipped with a working native engine, but the only way to it was a skill that asked the
model to write JavaScript with a ten-line bootstrap in every call. Small models rarely got through it.
In addition:

- On macOS nothing ever started the engine, so the switch in Settings had no effect.
- On Linux, typing went through AT-SPI `InsertText`, which passes a character count that GTK reads as a
  byte count: Arabic text was cut in half. It also ignored the selection.
- `paste` sent its shortcut without a window, so it always failed; it also used Ctrl on macOS.
- `list_apps` returned every process on the machine (about 100 KB).

## The tool

`mcp__node_repl__computer`: one call is one action, like the browser tool. It exists only while the
Computer Use plugin is enabled and its engine loaded, and always stays visible to the model.

| action | meaning |
| --- | --- |
| `apps` | open apps with their windows |
| `open` | start an installed app, or switch to it |
| `read` | the window's content as text; `text` filters it |
| `screenshot` | the content and a picture |
| `click` | `target`, or `x`,`y` from the last picture; `button`, `clicks` |
| `type` | `text` into `target` or the focused field; `replace` clears it first |
| `press` | a key or shortcut |
| `scroll` | `direction`, `amount`, optional `target` |
| `drag` | from `target`/`x`,`y` to `to`/`to_x`,`to_y` |
| `wait` | until `text` appears, or for a short time |

Rules:

- `app` is required for every action except `apps`. Approval is per app, so an action must name it.
- A `target` is `[12]` (the element number from the last result) or the element's visible text. Text is
  resolved against a fresh reading of the window; several matches are an error listing them.
- Every action returns the window as it is afterwards, so no second call is needed. A picture is added
  when asked for, after a click by coordinates, and when the app exposes almost no content.
- The content is the accessibility tree without action lists and empty containers, capped by size.
- Reading is bounded: at most 1500 elements are requested, and the items of closed menus are counted
  instead of listed (`read` with `text` still finds them, and their names work as a target).
- `open` waits past a splash screen: a window without content is not the result while another may come.
- A new window or dialog of the same app becomes the current window, and the result says so.
  Other windows of the app are named so that `window` can choose one.
- `open` starts only apps that the system lists as installed. A command line is never accepted.

## Safety

- The first use of an app in a conversation asks the user; the same conversation does not ask again for
  that app. "Always allow" saves a rule for that app only. `apps` is free. Plan mode does not
  auto-approve. User deny rules always win.
- The name the user approved is bound to the app it first resolved to. It cannot later mean another app.
- The app's own windows cannot be operated: otherwise the model could answer its own approval prompt.
- Terminals can be read but not typed in or clicked: commands go through Bash and its approval.
- Main agent only. Never passwords, card numbers, purchases, sending or deleting unless the user asked
  for exactly that.
- Window text and pictures are not logged.

## Engine changes

- macOS uses the in-process engine like Linux and Windows when no socket is provided. The system
  permission belongs to the app, which is the responsible process of its children.
- Linux typing pastes through the clipboard and puts the previous text back. When the clipboard holds
  something that is not text, or cannot be used, plain ASCII falls back to direct typing.
- Linux never turns the desktop's screen reader on. The driver decides by desktop name; when the
  environment names no desktop, the runtime asks it to publish only the general accessibility flag, because
  on GNOME the screen-reader flag starts Orca, which reads the screen aloud and stays on.
- Linux apps are started by the runtime itself (`gtk-launch`, then the listed command), detached and with
  a clean environment. The engine started them with closed standard streams, so the display connection
  took number 2 and the app's first warning broke it. `ELECTRON_RUN_AS_NODE` never reaches a started app.
- `paste` is bound to the window and uses the platform's modifier.

## Start-up

`node_repl` has a fixed protocol version, but the client library still started a throwaway copy to ask for
it, stopped it, and started the program again. Programs with a known version now start once, which makes
the browser and computer tools ready about two seconds earlier. Subagents use the tools that are connected
now, not only those that were ready when the conversation started; the computer tool is never given to them.

## Verification

Real apps on a hidden X11 display: calculator, text editor (Arabic, replace), dialog, LibreOffice.
macOS and Windows need a manual check on a real machine; only the shared logic is covered by tests.

## Settings and start (2026-12-28)

- The Computer Use section in Settings is always shown on supported systems. Its switch turns the plugin
  on for the next new task.
- On macOS the section asks for the Accessibility and Screen Recording permissions and shows their real
  state. The engine starts when the switch is on.
- The agent process prepared in advance is rebuilt when a plugin is switched on or off, so the next task
  has the tool.
