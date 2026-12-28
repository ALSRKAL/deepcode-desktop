#!/usr/bin/env node
/**
 * 把已构建好的桌面应用打成签名的轻量更新。
 *
 *   DEEPCODE_LIVE_BASE_REF=v0.1.28 DEEPCODE_LIVE_SIGNING_KEY=… \
 *     node scripts/live-update/pack.mjs --notes-ar "…" --notes-en "…" [--out dist/live-update]
 *
 * 构建时也必须设置同一个 DEEPCODE_LIVE_BASE_REF，这样代码里的版本号才等于用户已安装的版本。
 */
import { appendFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { collectRollingAppVersion } from "../rolling-app-version.mjs";
import { assertBuildsOn, git } from "./base-release.mjs";
import { collectFiles, publicKeyOf, readSigningKey, writeLightUpdate } from "./package-format.mjs";

const root = resolve(import.meta.dirname, "../..");
const { values } = parseArgs({
  options: {
    "notes-ar": { type: "string", default: "" },
    "notes-en": { type: "string", default: "" },
    out: { type: "string", default: "dist/live-update" },
    platform: { type: "string", default: `${process.platform}-${process.arch}` },
  },
});

const baseRef = process.env.DEEPCODE_LIVE_BASE_REF?.trim();
if (!baseRef) throw new Error("DEEPCODE_LIVE_BASE_REF (the installed release's tag) is required");
assertBuildsOn(baseRef, root);

const { appVersion: baseVersion } = collectRollingAppVersion();
const built = JSON.parse(
  await readFile(resolve(root, "packages/desktop/out/metadata/build-meta.json"), "utf8"),
);
if (built.appVersion !== baseVersion)
  throw new Error(`The app was built as ${built.appVersion}, but ${baseRef} is ${baseVersion}`);

const privateKey = readSigningKey(process.env.DEEPCODE_LIVE_SIGNING_KEY);
// 用错密钥的包没有任何应用会接受；在发布之前就要发现。
const expected = process.env.DEEPCODE_LIVE_PUBLIC_KEY?.trim();
if (expected && expected !== publicKeyOf(privateKey))
  throw new Error("The signing key does not match the public key inside the app");

// 序号取自 commit 数：后发布的总是更大，不需要在别处保存计数。
const sequence = Number(git(["rev-list", "--count", "HEAD"], root));
const id = `${sequence}-${git(["rev-parse", "--short=9", "HEAD"], root)}`;
const result = await writeLightUpdate({
  files: await collectFiles({
    outDir: resolve(root, "packages/desktop/out"),
    agentDir: resolve(root, `packages/desktop/bundled-agents/${values.platform}/glm`),
  }),
  id,
  sequence,
  baseVersion,
  notes: { ar: values["notes-ar"], en: values["notes-en"] },
  privateKey,
  targetDir: resolve(root, values.out),
});
console.log(
  `light update ${id} for ${baseVersion}: ${result.files} files, ${(result.raw / 1e6).toFixed(1)} MB, download ${(result.size / 1e6).toFixed(1)} MB`,
);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `id=${id}\n`);
