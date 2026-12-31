import { z } from "zod";

/**
 * 站点对已安装应用的远程控制（docs/specs/remote-control-and-light-updates.md）。
 * 服务端契约在 deepcode-studio 仓库 packages/shared/src/web.ts。
 *
 * 逐字段容错：一个坏字段不能让“关闭坏掉的工具”这种更重要的字段失效。
 */
export const REMOTE_AGENT_NOTE_MAX = 4_000;

/** 相对于应用数据根目录（`~` 或 ZCODE_DATA_BASE_DIR）。 */
export const REMOTE_CONTROL_FILE = [".deepcode", "live", "control.json"] as const;
export const MANAGED_CONTENT_DIR = [".deepcode", "managed"] as const;

const NoticeSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.object({ ar: z.string().max(500), en: z.string().max(500) }),
  tone: z.enum(["info", "warning"]).catch("info"),
  linkPath: z.string().max(300).nullable().catch(null),
  /** 送给这位客户的计划，领取后才生效。 */
  gift: z.boolean().catch(false),
});
export type RemoteNotice = z.infer<typeof NoticeSchema>;

const LightUpdateOfferSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9.-]{2,78}$/),
  sequence: z.number().int().positive(),
  manifestUrl: z.url(),
  signatureUrl: z.url(),
  archiveUrl: z.url(),
});
export type LightUpdateOffer = z.infer<typeof LightUpdateOfferSchema>;

/** 丢掉不认识的条目，保留其余的。 */
function listOf<T>(item: z.ZodType<T>, max: number) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((values) =>
      values
        .flatMap((value) => {
          const parsed = item.safeParse(value);
          return parsed.success ? [parsed.data] : [];
        })
        .slice(0, max),
    );
}

export const RemoteControlSchema = z.object({
  disabled: listOf(z.string().max(60), 50),
  agentNote: z
    .string()
    .catch("")
    .transform((text) => text.slice(0, REMOTE_AGENT_NOTE_MAX)),
  notices: listOf(NoticeSchema, 5),
  live: LightUpdateOfferSchema.nullable().catch(null),
  stopped: listOf(z.string().max(80), 200),
});
export type RemoteControl = z.infer<typeof RemoteControlSchema>;

export const NO_REMOTE_CONTROL: RemoteControl = {
  disabled: [],
  agentNote: "",
  notices: [],
  live: null,
  stopped: [],
};

/** 不是对象（例如代理返回的 HTML）时返回 null，调用方继续用旧的。 */
export function parseRemoteControl(value: unknown): RemoteControl | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const parsed = RemoteControlSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** renderer 可见的状态：不含更新包地址和给 Agent 的文字。 */
export interface RemoteControlView {
  disabled: string[];
  notices: RemoteNotice[];
  /** 已下载、重启后生效的轻量更新。 */
  readyUpdate: { id: string; notes: { ar: string; en: string } } | null;
}
