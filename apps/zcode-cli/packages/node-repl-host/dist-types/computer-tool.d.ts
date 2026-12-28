import { type ComputerToolInput } from "@zcode/shared/computer-tool";
import { type ComputerDesk, type InstalledApp } from "./computer-tool-desk.js";
export interface ComputerToolOutput {
    text: string;
    isError?: boolean;
    image?: {
        data: string;
        mimeType: string;
    };
    /** 工具卡显示的应用名与图标来源。 */
    app?: {
        appKey: string;
        displayName: string;
    };
}
/** 一个会话的桌面操作状态：模型最后看到的窗口，以及用户批准的名字各指哪个应用。 */
export declare class ComputerToolSession {
    #private;
    private readonly platform;
    readonly knownApps: Map<number, InstalledApp | undefined>;
    constructor(platform?: string);
    run(desk: ComputerDesk, input: ComputerToolInput): Promise<ComputerToolOutput>;
}
//# sourceMappingURL=computer-tool.d.ts.map