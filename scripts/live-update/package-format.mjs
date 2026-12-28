// 轻量更新包的写入端；读取端是 packages/desktop/src/live/package.ts（格式见
// docs/specs/remote-control-and-light-updates.md）。
import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants } from "node:zlib";

const compress = promisify(brotliCompress);
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const NATIVE = /\.(node|so|dll|dylib|exe)$/i;

/** 构建过程的副产物，以及永远来自安装包的 live/process.js。 */
function isLeftOut(path) {
  const name = path.split("/").at(-1);
  return (
    /\.(map|tsbuildinfo|d\.ts|d\.mts)$/.test(name) ||
    /^\..*-build-ready$/.test(name) ||
    name === ".DS_Store" ||
    path.startsWith("out/live/") ||
    path === "out/package.json"
  );
}

async function listFiles(root, prefix) {
  const files = [];
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = `${prefix}/${entry.name}`;
    // node_modules 留在安装包里：依赖有变化就必须发完整版本。
    if (entry.name === "node_modules" || isLeftOut(path)) continue;
    if (entry.isDirectory()) files.push(...(await listFiles(join(root, entry.name), path)));
    else if (entry.isFile()) files.push({ path, source: join(root, entry.name) });
    else throw new Error(`light update: ${path} is not a plain file`);
  }
  return files;
}

export async function collectFiles({ outDir, agentDir }) {
  const files = [...(await listFiles(outDir, "out")), ...(await listFiles(agentDir, "glm"))];
  const native = files.filter(({ path }) => NATIVE.test(path));
  if (native.length > 0)
    throw new Error(`light update cannot carry native files: ${native.map((f) => f.path)}`);
  // 最后一项：开发态的暂存只有 zcode.cjs，没有内置插件；那样的包会让所有工具消失。
  for (const needed of [
    "out/main/gui.js",
    "out/renderer/index.html",
    "glm/zcode.cjs",
    "glm/packages/node-repl-host/",
  ])
    if (!files.some(({ path }) => path.startsWith(needed)))
      throw new Error(`light update: ${needed} is missing; build the desktop app first`);
  return Promise.all(
    files.map(async ({ path, source }) => ({
      path,
      data: await readFile(source),
      exec: ((await stat(source)).mode & 0o100) !== 0,
    })),
  );
}

/** 只读环境变量，永不打印。base64 的 PKCS#8 DER。 */
export function readSigningKey(value) {
  if (!value?.trim()) throw new Error("light update: no signing key (DEEPCODE_LIVE_SIGNING_KEY)");
  const key = createPrivateKey({
    key: Buffer.from(value.trim(), "base64"),
    format: "der",
    type: "pkcs8",
  });
  if (key.asymmetricKeyType !== "ed25519") throw new Error("light update: the key is not Ed25519");
  return key;
}

export function publicKeyOf(privateKey) {
  return createPublicKey(privateKey).export({ type: "spki", format: "der" }).toString("base64");
}

/** 写出站点与应用需要的三个文件。 */
export async function writeLightUpdate({
  files,
  id,
  sequence,
  baseVersion,
  notes,
  privateKey,
  targetDir,
  quality = 9,
}) {
  const raw = Buffer.concat(files.map(({ data }) => data));
  const archive = await compress(raw, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: quality,
      [constants.BROTLI_PARAM_LGWIN]: 24,
      [constants.BROTLI_PARAM_SIZE_HINT]: raw.byteLength,
    },
  });
  const manifest = Buffer.from(
    JSON.stringify({
      format: 1,
      id,
      sequence,
      baseVersion,
      notes,
      archive: { sha256: sha256(archive), size: archive.byteLength },
      files: files.map(({ path, data, exec }) => ({
        path,
        sha256: sha256(data),
        size: data.byteLength,
        ...(exec ? { exec: true } : {}),
      })),
    }),
  );
  await mkdir(targetDir, { recursive: true });
  const at = (extension) => join(targetDir, `${id}.${extension}`);
  await writeFile(at("json"), manifest);
  await writeFile(at("sig"), sign(null, manifest, privateKey).toString("base64"));
  await writeFile(at("dclive"), archive);
  return { files: files.length, raw: raw.byteLength, size: archive.byteLength };
}
