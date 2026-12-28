import type { Tool } from "@modelcontextprotocol/server";
import { type BrowserToolInput } from "@zcode/shared/browser-tool";
import { type NodeReplRequestMeta } from "@zcode/core/repl";
import type { ProjectFileSites } from "./project-file-site.js";
export declare const browserTool: Tool;
export declare const BROWSER_TOOL_TIMEOUT_MS = 90000;
/** 只有 Browser Use 启用且接上了浏览器时才提供；只启用 Computer Use 时不出现。 */
export declare function isBrowserToolAvailable(env?: NodeJS.ProcessEnv): boolean;
/**
 * `browser` 是宿主自己的代码，不执行模型写的 JavaScript，所以不需要一次性 Worker；
 * 仍借用 NodeReplSession 收集截图来源与页面 meta，让结果和 `js` 走完全相同的后续链路。
 */
export declare function executeBrowserTool(input: {
    action: BrowserToolInput;
    documentationRoot: string;
    lastSeenUrl: string | undefined;
    requestMeta: NodeReplRequestMeta;
    sites: ProjectFileSites;
    signal: AbortSignal;
}): Promise<{
    [x: string]: unknown;
    content: ({
        type: "text";
        text: string;
        annotations?: {
            audience?: ("user" | "assistant")[] | undefined;
            priority?: number | undefined;
            lastModified?: string | undefined;
        } | undefined;
        _meta?: {
            [x: string]: unknown;
        } | undefined;
    } | {
        type: "image";
        data: string;
        mimeType: string;
        annotations?: {
            audience?: ("user" | "assistant")[] | undefined;
            priority?: number | undefined;
            lastModified?: string | undefined;
        } | undefined;
        _meta?: {
            [x: string]: unknown;
        } | undefined;
    } | {
        type: "audio";
        data: string;
        mimeType: string;
        annotations?: {
            audience?: ("user" | "assistant")[] | undefined;
            priority?: number | undefined;
            lastModified?: string | undefined;
        } | undefined;
        _meta?: {
            [x: string]: unknown;
        } | undefined;
    } | {
        uri: string;
        name: string;
        type: "resource_link";
        description?: string | undefined;
        mimeType?: string | undefined;
        size?: number | undefined;
        annotations?: {
            audience?: ("user" | "assistant")[] | undefined;
            priority?: number | undefined;
            lastModified?: string | undefined;
        } | undefined;
        _meta?: {
            [x: string]: unknown;
        } | undefined;
        icons?: {
            src: string;
            mimeType?: string | undefined;
            sizes?: string[] | undefined;
            theme?: "light" | "dark" | undefined;
        }[] | undefined;
        title?: string | undefined;
    } | {
        type: "resource";
        resource: {
            uri: string;
            text: string;
            mimeType?: string | undefined;
            _meta?: {
                [x: string]: unknown;
            } | undefined;
        } | {
            uri: string;
            blob: string;
            mimeType?: string | undefined;
            _meta?: {
                [x: string]: unknown;
            } | undefined;
        };
        annotations?: {
            audience?: ("user" | "assistant")[] | undefined;
            priority?: number | undefined;
            lastModified?: string | undefined;
        } | undefined;
        _meta?: {
            [x: string]: unknown;
        } | undefined;
    })[];
    _meta?: {
        [x: string]: unknown;
        "io.modelcontextprotocol/serverInfo"?: {
            version: string;
            name: string;
            websiteUrl?: string | undefined;
            description?: string | undefined;
            icons?: {
                src: string;
                mimeType?: string | undefined;
                sizes?: string[] | undefined;
                theme?: "light" | "dark" | undefined;
            }[] | undefined;
            title?: string | undefined;
        } | undefined;
    } | undefined;
    structuredContent?: unknown;
    isError?: boolean | undefined;
}>;
export declare function rememberPageUrl(pages: Map<string, string>, sessionKey: string, meta: Record<string, unknown> | undefined): void;
export declare function describeBrowserInputProblem(raw: unknown): string;
export declare function toolError(text: string): {
    content: {
        type: "text";
        text: string;
    }[];
    isError: boolean;
};
//# sourceMappingURL=browser-tool-call.d.ts.map