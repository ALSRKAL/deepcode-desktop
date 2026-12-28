import type { Tool } from "@modelcontextprotocol/server";
import { type NodeReplRequestMeta } from "@zcode/core/repl";
import { type ComputerToolInput } from "@zcode/shared/computer-tool";
import type { ComputerUseRuntime } from "@zcode/zcode-cua";
import { ComputerToolSession } from "./computer-tool.js";
export declare const computerTool: Tool;
/**
 * 所有会话的 `computer` 调用。桌面只有一个：不同会话同时操作会互相抢焦点，因此逐个执行；
 * 一次调用失败不影响排在后面的调用。
 */
export declare function createComputerToolCalls(runtime: ComputerUseRuntime): {
    dispose(): void;
    handle(call: {
        input: unknown;
        requestMeta: NodeReplRequestMeta;
        sessionKey: string;
        signal: AbortSignal;
    }): Promise<{
        content: {
            type: "text";
            text: string;
        }[];
        isError: boolean;
    } | {
        _meta: {
            "zcode/nodeReplCuaApp"?: {
                appKey: string;
                displayName: string;
            } | undefined;
            "zcode/nodeReplEmittedImage"?: boolean | undefined;
        };
        isError?: boolean | undefined;
        content: ({
            data: string;
            mimeType: string;
            type: "image";
            text?: undefined;
        } | {
            type: "text";
            text: string;
        })[];
    }>;
};
/** 不执行模型写的代码，因此直接调用引擎，不经过一次性 Worker。 */
export declare function executeComputerTool(input: {
    action: ComputerToolInput;
    requestMeta: NodeReplRequestMeta;
    runtime: ComputerUseRuntime;
    session: ComputerToolSession;
    signal: AbortSignal;
}): Promise<{
    content: {
        type: "text";
        text: string;
    }[];
    isError: boolean;
} | {
    _meta: {
        "zcode/nodeReplCuaApp"?: {
            appKey: string;
            displayName: string;
        } | undefined;
        "zcode/nodeReplEmittedImage"?: boolean | undefined;
    };
    isError?: boolean | undefined;
    content: ({
        data: string;
        mimeType: string;
        type: "image";
        text?: undefined;
    } | {
        type: "text";
        text: string;
    })[];
}>;
//# sourceMappingURL=computer-tool-call.d.ts.map