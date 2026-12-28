/**
 * 没有开发服务器的静态页面：从回环地址按项目目录提供文件，浏览器因此不需要 file://，
 * ES module、fetch 和相对路径也都按真实网站工作。
 *
 * 只监听 127.0.0.1，且只响应带随机名字的 `<name>.localhost`：其它本机程序或网页即使猜到端口，
 * 也读不到项目文件（同时挡住 DNS rebinding）。以点开头的文件和目录（.env、.git），以及网页用不到的
 * 文件类型（源码、数据库、密钥）一律 404：页面脚本能读到的东西就能发出去。
 */
export declare class ProjectFileSites {
    private server;
    private listening;
    private readonly sites;
    /** 返回这个 HTML 文件的访问地址；文件不在项目里或不存在时抛出可读错误。 */
    urlFor(path: string, projectDirectory: string): Promise<string>;
    dispose(): void;
    private listen;
    private respond;
}
//# sourceMappingURL=project-file-site.d.ts.map