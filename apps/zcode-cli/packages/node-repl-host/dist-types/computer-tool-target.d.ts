import { type DeskElement, type DesktopWindow, type InstalledApp } from "./computer-tool-desk.js";
export declare function isOwnWindow(window: Pick<DesktopWindow, "app" | "process">): boolean;
export declare function isTerminalWindow(window: Pick<DesktopWindow, "app" | "process">): boolean;
/** 应用身份：同一个可执行程序的所有窗口。用户批准的名字绑定到它。 */
export declare function appIdentity(window: DesktopWindow): string;
/** 按名字找已打开的应用；名字含糊时要求模型写清楚，不替它挑。 */
export declare function findAppWindows(windows: readonly DesktopWindow[], name: string, boundIdentity: string | undefined): DesktopWindow[];
/** 只从系统登记的应用里选；模型给的字符串永远不会被当成命令执行。 */
export declare function findInstalledApp(apps: readonly InstalledApp[], name: string): InstalledApp;
export declare function pickWindow(windows: readonly DesktopWindow[], title: string | undefined, currentId: number | undefined): DesktopWindow;
/** `[12]` 形式的元素编号。裸数字按可见文字处理：计算器上的 "7" 是按键，不是第 7 个元素。 */
export declare function parseElementNumber(target: string): number | undefined;
export declare function describeElement(element: DeskElement): string;
export declare function findElement(elements: readonly DeskElement[], target: string, nth: number | undefined): DeskElement;
//# sourceMappingURL=computer-tool-target.d.ts.map