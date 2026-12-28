import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ComputerUseRuntime, ComputerUseRuntimeContext } from "@zcode/zcode-cua";
/** 给模型看的失败原因；其余异常仍按内部错误处理。 */
export declare class ComputerStepError extends Error {
}
export interface DesktopWindow {
    pid: number;
    windowId: number;
    /** 操作系统报告的进程或应用名，作为应用身份。 */
    process: string;
    /** 用户认识的名字，例如 "Calculator"。 */
    app: string;
    title: string;
    front: number;
    /** 图标定位键，格式与界面的 cuaAppKeyToIconRequest 一致。 */
    appKey: string;
}
export interface InstalledApp {
    name: string;
    pid: number;
    bundleId?: string;
    launchPath?: string;
}
export interface DeskElement {
    index: number;
    role: string;
    label: string;
    value: string;
    clickable: boolean;
    parent?: number;
}
export interface WindowState {
    stateId: string;
    tree: string;
    truncated: boolean;
    elements: DeskElement[];
    image?: {
        data: string;
        mimeType: string;
        width?: number;
        height?: number;
    };
}
/** 原生引擎的窄封装：只做类型收窄，不做任何平台判断。 */
export declare class ComputerDesk {
    #private;
    private readonly runtime;
    private readonly context;
    private readonly signal;
    /** 进程对应的应用登记，跨调用保留：列出全部应用要一百多毫秒，不值得每一步都做。 */
    private readonly known;
    constructor(runtime: ComputerUseRuntime, context: ComputerUseRuntimeContext, signal: AbortSignal, 
    /** 进程对应的应用登记，跨调用保留：列出全部应用要一百多毫秒，不值得每一步都做。 */
    known?: Map<number, InstalledApp | undefined>);
    call(toolName: string, args?: Record<string, unknown>): Promise<CallToolResult>;
    installed(): Promise<InstalledApp[]>;
    windows(): Promise<DesktopWindow[]>;
    observe(window: DesktopWindow, withImage: boolean): Promise<WindowState>;
}
//# sourceMappingURL=computer-tool-desk.d.ts.map