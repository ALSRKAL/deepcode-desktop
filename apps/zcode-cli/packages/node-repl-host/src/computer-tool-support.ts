import type { ComputerToolInput } from "@zcode/shared/computer-tool";
import {
  ComputerStepError,
  type DeskElement,
  type DesktopWindow,
  type InstalledApp,
  type WindowState,
} from "./computer-tool-desk.js";
import {
  appIdentity,
  describeElement,
  findElement,
  isOwnWindow,
  isTerminalWindow,
  parseElementNumber,
} from "./computer-tool-target.js";

export interface Target {
  name: string;
  wire: Record<string, unknown>;
}

export function hasTarget(input: ComputerToolInput): boolean {
  return input.target !== undefined || input.x !== undefined || input.y !== undefined;
}

export function elementOf(state: WindowState, target: string, nth: number | undefined): DeskElement {
  const index = parseElementNumber(target);
  if (index === undefined) return findElement(state.elements, target, nth);
  const element = state.elements.find((candidate) => candidate.index === index);
  if (!element) throw new ComputerStepError(`There is no element [${index}] in the window.`);
  return element;
}

export function canFind(state: WindowState, target: string, nth: number | undefined): boolean {
  try {
    findElement(state.elements, target, nth);
    return true;
  } catch {
    return false;
  }
}

export function toTarget(state: WindowState, element: DeskElement): Target {
  return {
    name: describeElement(element),
    wire: { type: "element", index: element.index, state_id: state.stateId },
  };
}

export function elementTarget(state: WindowState, target: string, nth: number | undefined): Target {
  return toTarget(state, elementOf(state, target, nth));
}

export function listApps(windows: readonly DesktopWindow[]): string {
  const apps = new Map<string, { name: string; titles: string[]; note: string }>();
  for (const window of windows) {
    const entry = apps.get(appIdentity(window)) ?? {
      name: window.app,
      titles: [],
      note: isOwnWindow(window) ? " (cannot be operated)" : isTerminalWindow(window) ? " (can only be read)" : "",
    };
    entry.titles.push(`"${window.title}"`);
    apps.set(appIdentity(window), entry);
  }
  const lines = [...apps.values()].map((app) => `- ${app.name}${app.note}: ${app.titles.join(", ")}`);
  return [
    lines.length > 0 ? "Open apps:" : "No app window is open.",
    ...lines,
    "Any installed app can be started with open.",
  ].join("\n");
}

/** 把登记的全部标识交给启动层，由它按平台选用。 */
export function launchTarget(app: InstalledApp): Record<string, unknown> {
  return {
    name: app.name,
    ...(app.bundleId ? { bundle_id: app.bundleId } : {}),
    ...(app.launchPath ? { launch_path: app.launchPath } : {}),
  };
}

export function appLabel(window: DesktopWindow): { appKey: string; displayName: string } {
  return { appKey: window.appKey, displayName: window.app };
}
