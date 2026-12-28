import type { ProjectFileSites } from "./project-file-site.js";
/**
 * 把 `open` 的地址变成真正可以访问的 http 地址。必须在宿主主线程执行：
 * 项目文件的预览服务器要活得比一次调用久。
 */
export declare function resolveBrowserToolUrl(input: {
    raw: string | undefined;
    workspacePath: string | undefined;
    /** 项目在另一台机器上：这里的 localhost 和磁盘都不是浏览器所在的那台。 */
    remote: boolean;
    sites: ProjectFileSites;
    signal: AbortSignal;
    localServerWaitMs?: number;
}): Promise<string>;
//# sourceMappingURL=browser-tool-url.d.ts.map