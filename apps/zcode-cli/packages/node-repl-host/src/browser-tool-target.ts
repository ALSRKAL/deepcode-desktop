import { setTimeout as delay } from "node:timers/promises";
import type { BrowserTabs, PlaywrightLocator, Tab } from "@zcode/core/browser-client";
import type { BrowserToolInput } from "@zcode/shared/browser-tool";
import { describe } from "./browser-tool-page.js";

const TARGET_WAIT_MS = 4_000;
/** 页面快照里会出现、且可以被操作的角色；纯文本 target 先按这些角色的名字找。 */
const CLICKABLE_ROLES = [
  "button",
  "link",
  "menuitem",
  "tab",
  "checkbox",
  "radio",
  "switch",
  "option",
  "combobox",
] as const;
const EDITABLE_ROLES = ["textbox", "searchbox", "combobox", "spinbutton"] as const;


export async function locate(
  tabs: BrowserTabs,
  tab: Tab,
  input: BrowserToolInput,
  kind: "any" | "editable" = "any",
): Promise<PlaywrightLocator> {
  const target = input.target;
  if (!target) {
    throw new Error(
      `Action "${input.action}" needs a target, for example button "Save" or the visible text.`,
    );
  }
  const candidates = candidateLocators(tab, target, kind);
  const deadline = Date.now() + TARGET_WAIT_MS;
  for (;;) {
    for (const candidate of candidates) {
      const visible = candidate.filter({ visible: true });
      const count = await visible.count();
      if (count === 0) continue;
      if (input.nth) {
        if (input.nth <= count) return visible.nth(input.nth - 1);
        throw new Error(`Only ${count} visible match(es) for ${target}; nth ${input.nth} is too high.`);
      }
      if (count === 1) return visible;
      throw new Error(
        `${count} visible elements match ${target}. Say which one with nth (1 is the first), or use a more exact target.`,
      );
    }
    if (Date.now() >= deadline) break;
    await delay(200);
  }
  const page = await describe(tabs, "The page now:");
  throw new Error(`Nothing visible on the page matches ${target}.\n\n${page.text}`);
}

/** 由精确到宽松排列；locate 取第一个有可见匹配的，不会把宽松匹配混进精确结果。 */
function candidateLocators(
  tab: Tab,
  target: string,
  kind: "any" | "editable",
): PlaywrightLocator[] {
  const page = tab.playwright;
  if (/^css=/iu.test(target)) return [page.locator(target)];
  // 快照行的写法：`- button "Save" [disabled]`，名字按 JSON 字符串转义。
  const line = /^(?:-\s*)?([a-z]+)\s+("(?:[^"\\]|\\.)*")/iu.exec(target);
  if (line) {
    const role = line[1]!.toLowerCase();
    const name = readQuoted(line[2]!);
    if (role === "text") return [page.getByText(name, { exact: true }), page.getByText(name)];
    return [
      page.getByRole(role, { name, exact: true }),
      page.getByRole(role, { name }),
      // 模型记错角色（把链接叫成按钮）时，名字仍然足以唯一确定元素。
      ...byName(tab, name, kind, true),
    ];
  }
  const text = target.trim();
  return [...byName(tab, text, kind, true), ...byName(tab, text, kind, false)];
}

function byName(
  tab: Tab,
  name: string,
  kind: "any" | "editable",
  exact: boolean,
): PlaywrightLocator[] {
  const page = tab.playwright;
  const fields = [
    page.getByLabel(name, { exact }),
    page.getByPlaceholder(name, { exact }),
    ...EDITABLE_ROLES.map((role) => page.getByRole(role, { name, exact })),
  ];
  if (kind === "editable") return fields;
  return [
    ...CLICKABLE_ROLES.map((role) => page.getByRole(role, { name, exact })),
    ...fields,
    page.getByText(name, { exact }),
  ];
}

function readQuoted(quoted: string): string {
  try {
    return JSON.parse(quoted) as string;
  } catch {
    return quoted.slice(1, -1);
  }
}
