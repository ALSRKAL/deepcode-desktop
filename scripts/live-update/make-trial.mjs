#!/usr/bin/env node
/**
 * CI 用：用一次性密钥做出“好的”和“坏的”两个轻量更新，供每个系统上的安装包检查使用。
 *   node scripts/live-update/make-trial.mjs keys <dir>    先生成密钥（公钥要编进应用）
 *   node scripts/live-update/make-trial.mjs pack <dir>    构建完成后打包
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { collectFiles, publicKeyOf, readSigningKey, writeLightUpdate } from "./package-format.mjs";

const root = resolve(import.meta.dirname, "../..");
const [command, dirArgument] = process.argv.slice(2);
if (!["keys", "pack"].includes(command) || !dirArgument)
  throw new Error("usage: make-trial.mjs keys|pack <dir>");
const dir = resolve(dirArgument);
const keyPath = join(dir, "test-key");

if (command === "keys") {
  await mkdir(dir, { recursive: true });
  const { privateKey } = generateKeyPairSync("ed25519");
  const encoded = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
  await writeFile(keyPath, encoded, { mode: 0o600 });
  await writeFile(join(dir, "public-key"), publicKeyOf(privateKey));
} else {
  const privateKey = readSigningKey(await readFile(keyPath, "utf8"));
  const meta = JSON.parse(
    await readFile(join(root, "packages/desktop/out/metadata/build-meta.json"), "utf8"),
  );
  const files = await collectFiles({
    outDir: join(root, "packages/desktop/out"),
    agentDir: join(root, `packages/desktop/bundled-agents/${process.platform}-${process.arch}/glm`),
  });
  const broken = files.map((file) =>
    file.path === "out/main/gui.js"
      ? { ...file, data: Buffer.from('throw new Error("broken on purpose");\n') }
      : file,
  );
  const variants = [
    ["901-good", 901, files],
    ["902-crash", 902, broken],
  ];
  await Promise.all(
    variants.map(async ([id, sequence, list]) => {
      const result = await writeLightUpdate({
        files: list,
        id,
        sequence,
        baseVersion: meta.appVersion,
        notes: { ar: "تحسين تجريبي.", en: "Trial improvement." },
        privateKey,
        targetDir: dir,
        quality: 5,
      });
      console.log(`${id}: ${result.files} files, ${(result.size / 1e6).toFixed(1)} MB`);
    }),
  );
  // 只有公钥和已签名的包需要离开这台机器。
  await rm(keyPath);
}
