import type { ComputerToolInput } from "@zcode/shared/computer-tool";
import { type DeskElement, type DesktopWindow, type InstalledApp, type WindowState } from "./computer-tool-desk.js";
export interface Target {
    name: string;
    wire: Record<string, unknown>;
}
export declare function hasTarget(input: ComputerToolInput): boolean;
export declare function elementOf(state: WindowState, target: string, nth: number | undefined): DeskElement;
export declare function canFind(state: WindowState, target: string, nth: number | undefined): boolean;
export declare function toTarget(state: WindowState, element: DeskElement): Target;
export declare function elementTarget(state: WindowState, target: string, nth: number | undefined): Target;
export declare function listApps(windows: readonly DesktopWindow[]): string;
/** 把登记的全部标识交给启动层，由它按平台选用。 */
export declare function launchTarget(app: InstalledApp): Record<string, unknown>;
export declare function appLabel(window: DesktopWindow): {
    appKey: string;
    displayName: string;
};
//# sourceMappingURL=computer-tool-support.d.ts.map