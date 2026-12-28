/** 轻量更新在本机的状态。bootstrap 与 main 都会写，因此每次都整份原子替换。 */
import { randomInt } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface InstalledLive {
  id: string;
  sequence: number;
  baseVersion: string;
  /** 还没有证明自己之前启动过几次。 */
  starts: number;
  /** 主窗口与后台进程都就绪过一次。 */
  proven: boolean;
}

export interface LiveState {
  /** 0–99，决定灰度比例；只在本机生成一次。 */
  bucket: number;
  active: InstalledLive | null;
  /** 上一个证明过自己的轻量更新，active 失败时先回到它。 */
  previous: InstalledLive | null;
  /** 不再运行的更新：启动失败、文件被改动或被站点停用。 */
  refused: { id: string; baseVersion: string; reason: string }[];
  /** 各完整版本见过的最大序号，防止被降级到旧的更新。 */
  highest: { baseVersion: string; sequence: number } | null;
}

const MAX_REFUSED = 50;

/** 固定在 home 下：bootstrap 早于设置读取，此时还不知道用户自定义的数据目录。 */
export function defaultLiveDir(): string {
  return join(homedir(), ".deepcode", "live");
}

export function versionDir(liveDir: string, id: string): string {
  return join(liveDir, "versions", id);
}

function readInstalled(value: unknown): InstalledLive | null {
  const item = value as Partial<InstalledLive> | null | undefined;
  if (
    !item ||
    typeof item.id !== "string" ||
    !/^[a-z0-9][a-z0-9.-]{2,78}$/.test(item.id) ||
    typeof item.sequence !== "number" ||
    typeof item.baseVersion !== "string"
  )
    return null;
  return {
    id: item.id,
    sequence: item.sequence,
    baseVersion: item.baseVersion,
    starts: typeof item.starts === "number" ? item.starts : 0,
    proven: item.proven === true,
  };
}

export function readState(liveDir: string): LiveState {
  let value: Partial<LiveState> = {};
  try {
    value = (JSON.parse(readFileSync(join(liveDir, "state.json"), "utf8")) ?? {}) as typeof value;
  } catch {
    // 第一次运行，或文件损坏：都从安装版本重新开始。
  }
  const bucket = Number.isInteger(value.bucket) ? (value.bucket as number) : -1;
  const highest = value.highest;
  return {
    bucket: bucket >= 0 && bucket < 100 ? bucket : randomInt(100),
    active: readInstalled(value.active),
    previous: readInstalled(value.previous),
    refused: Array.isArray(value.refused)
      ? value.refused.filter((item) => typeof item?.id === "string")
      : [],
    highest:
      typeof highest?.sequence === "number" && typeof highest.baseVersion === "string"
        ? highest
        : null,
  };
}

export function writeState(liveDir: string, state: LiveState): void {
  mkdirSync(liveDir, { recursive: true });
  const path = join(liveDir, "state.json");
  const temporary = `${path}.${process.pid}`;
  writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(temporary, path);
}

/** active 不能再运行：记下原因，回到上一个证明过的更新，没有就回到安装版本。 */
export function refuse(state: LiveState, item: InstalledLive, reason: string): LiveState {
  return {
    ...state,
    active: state.active?.id === item.id ? state.previous : state.active,
    previous: null,
    refused: [
      ...state.refused.filter(({ id }) => id !== item.id),
      { id: item.id, baseVersion: item.baseVersion, reason },
    ].slice(-MAX_REFUSED),
  };
}
