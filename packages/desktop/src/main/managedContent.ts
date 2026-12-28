/** 登录用户的站点技能与 MCP 建议：定时调用已有的签名同步服务（docs/plan/01 §8.2）。 */
import { join } from "node:path";
import {
  DEEPCODE_DEVICE_CREDENTIAL_KEY,
  createManagedContentSyncService,
  type DeepCodeSession,
} from "@zcode/deepcode";
import { MANAGED_CONTENT_DIR } from "@zcode/shared";
import { DEEPCODE_SESSION_CREDENTIAL_KEY, type DeepCodeCredentialStore } from "./deepcodeAccount.js";

export interface ManagedContentDeps {
  credentials: Pick<DeepCodeCredentialStore, "load">;
  webOrigin: string;
  dataDir: () => string;
  /** 空：这个安装包不同步站点内容。 */
  publicKey: string;
  fetchImpl?: typeof fetch;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
}

export async function syncManagedContent(deps: ManagedContentDeps): Promise<void> {
  if (!deps.publicKey) return;
  try {
    const deviceKey = await deps.credentials.load(DEEPCODE_DEVICE_CREDENTIAL_KEY);
    const stored = await deps.credentials.load(DEEPCODE_SESSION_CREDENTIAL_KEY);
    if (!deviceKey || !stored) return;
    const { gatewayBaseUrl } = JSON.parse(stored) as DeepCodeSession;
    const result = await createManagedContentSyncService({
      gatewayBaseUrl,
      deviceKey,
      manifestPublicKeyBase64: deps.publicKey,
      managedRoot: join(deps.dataDir(), ...MANAGED_CONTENT_DIR),
      allowedArchiveOrigins: [new URL(deps.webOrigin).origin],
      fetchImpl: deps.fetchImpl,
      logger: deps.logger,
    }).sync();
    if (result.status === "error")
      deps.logger.info("[managed-content] not synced", { reason: result.error });
  } catch (error) {
    deps.logger.info("[managed-content] not synced", { reason: String(error) });
  }
}
