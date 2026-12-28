import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";

const MIME_TYPES: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".htm": "text/html; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".otf": "font/otf",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".xhtml": "application/xhtml+xml; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

interface ProjectSite {
  host: string;
  root: string;
  /** 最近一次打开的页面所在目录：`/style.css` 这类根路径在项目根找不到时从这里找。 */
  pageDirectory: string;
}

/**
 * 没有开发服务器的静态页面：从回环地址按项目目录提供文件，浏览器因此不需要 file://，
 * ES module、fetch 和相对路径也都按真实网站工作。
 *
 * 只监听 127.0.0.1，且只响应带随机名字的 `<name>.localhost`：其它本机程序或网页即使猜到端口，
 * 也读不到项目文件（同时挡住 DNS rebinding）。以点开头的文件和目录（.env、.git），以及网页用不到的
 * 文件类型（源码、数据库、密钥）一律 404：页面脚本能读到的东西就能发出去。
 */
export class ProjectFileSites {
  private server: Server | undefined;
  private listening: Promise<number> | undefined;
  private readonly sites = new Map<string, ProjectSite>();

  /** 返回这个 HTML 文件的访问地址；文件不在项目里或不存在时抛出可读错误。 */
  async urlFor(path: string, projectDirectory: string): Promise<string> {
    const root = await realpath(projectDirectory);
    const requested = isAbsolute(path) ? path : resolve(projectDirectory, path);
    const file = await realpath(requested).catch(() => undefined);
    if (!file || !(await stat(file)).isFile()) {
      throw new Error(`There is no file at ${path}. Check the path and try again.`);
    }
    if (!isServable(root, file)) {
      throw new Error(
        `${path} is outside the project folder or in a hidden folder, so it cannot be opened from disk.`,
      );
    }
    const port = await this.listen();
    let site = [...this.sites.values()].find((candidate) => candidate.root === root);
    if (!site) {
      site = {
        host: siteHost(root),
        root,
        pageDirectory: dirname(file),
      };
      this.sites.set(site.host, site);
    }
    site.pageDirectory = dirname(file);
    const pathname = relative(root, file).split(sep).map(encodeURIComponent).join("/");
    return `http://${site.host}:${port}/${pathname}`;
  }

  dispose(): void {
    this.sites.clear();
    this.server?.closeAllConnections();
    this.server?.close();
    this.server = undefined;
    this.listening = undefined;
  }

  private listen(): Promise<number> {
    this.listening ??= new Promise<number>((resolvePort, reject) => {
      const server = createServer((request, response) => {
        void this.respond(request, response).catch(() => {
          if (!response.headersSent) response.writeHead(500);
          response.end();
        });
      });
      this.server = server;
      // 预览服务器不应阻止 node_repl 进程退出。
      server.unref();
      server.once("error", (error) => {
        this.listening = undefined;
        reject(error);
      });
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (address && typeof address === "object") resolvePort(address.port);
        else reject(new Error("The preview server did not report a port"));
      });
    });
    return this.listening;
  }

  private async respond(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const site = this.sites.get((request.headers.host ?? "").replace(/:\d+$/u, "").toLowerCase());
    if (!site) return end(response, 403);
    if (request.method !== "GET" && request.method !== "HEAD") return end(response, 405);
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    } catch {
      return end(response, 400);
    }
    const file =
      (await findFile(site.root, site.root, pathname)) ??
      (await findFile(site.root, site.pageDirectory, pathname));
    const contentType = file && MIME_TYPES[extname(file.path).toLowerCase()];
    if (!file || !contentType) return end(response, 404);
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Length": file.size,
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    const stream = createReadStream(file.path);
    stream.once("error", () => response.destroy());
    stream.pipe(response);
  }
}

/** 地址栏里能认出是哪个项目，同时保留猜不到的随机部分。 */
function siteHost(root: string): string {
  const name = basename(root)
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 30)
    .replace(/-+$/u, "");
  return `${name || "project"}-${randomBytes(8).toString("hex")}.localhost`;
}

async function findFile(
  root: string,
  base: string,
  pathname: string,
): Promise<{ path: string; size: number } | undefined> {
  const candidate = join(base, pathname.endsWith("/") ? `${pathname}index.html` : pathname);
  const path = await realpath(candidate).catch(() => undefined);
  if (!path || !isServable(root, path)) return undefined;
  const info = await stat(path).catch(() => undefined);
  if (info?.isDirectory() && !pathname.endsWith("/")) return await findFile(root, base, `${pathname}/`);
  return info?.isFile() ? { path, size: info.size } : undefined;
}

/** realpath 之后再判断，符号链接不能把项目外的文件带进来。 */
function isServable(root: string, path: string): boolean {
  const inner = relative(root, path);
  if (!inner || isAbsolute(inner)) return inner === "";
  return inner.split(sep).every((part) => part !== ".." && !part.startsWith("."));
}

function end(response: ServerResponse, status: number): void {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(status === 404 ? "Not found" : "");
}
