// 轻量更新只能改安装包里“自己的 JS”。其余任何变化都必须发完整版本，这里负责拒绝。
import { execFileSync } from "node:child_process";

/** 这些路径的产物不在轻量更新里；改了它们而只发轻量更新，用户会拿到前后不配套的应用。 */
const FULL_VERSION_ONLY = [
  "pnpm-lock.yaml",
  "patches",
  ".nvmrc",
  "mise.toml",
  "config/default.json",
  "third-party",
  "apps/zcode-cli/pnpm-lock.yaml",
  "packages/zcode-cua",
  "packages/web",
  "packages/desktop/electron-builder.config.js",
  "packages/desktop/build",
  "packages/desktop/native",
  "packages/desktop/resources",
  "packages/desktop/src/live",
  "packages/desktop/src/main/bootstrap.ts",
];

export function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
}

export function blockedChanges(baseRef, cwd) {
  const out = git(["diff", "--name-only", `${baseRef}..HEAD`, "--", ...FULL_VERSION_ONLY], cwd);
  return out ? out.split("\n").filter((path) => !/\.test\.(ts|mjs)$/.test(path)) : [];
}

export function assertBuildsOn(baseRef, cwd) {
  try {
    git(["merge-base", "--is-ancestor", baseRef, "HEAD"], cwd);
  } catch {
    throw new Error(`${baseRef} is not part of this branch's history`);
  }
  const blocked = blockedChanges(baseRef, cwd);
  if (blocked.length > 0)
    throw new Error(
      `These changes since ${baseRef} need a full version, not a light update:\n  ${blocked.join("\n  ")}`,
    );
}

if (import.meta.main) {
  const baseRef = process.env.DEEPCODE_LIVE_BASE_REF?.trim();
  if (!baseRef) throw new Error("DEEPCODE_LIVE_BASE_REF is required");
  assertBuildsOn(baseRef, process.cwd());
  console.log(`A light update for ${baseRef} is possible.`);
}
