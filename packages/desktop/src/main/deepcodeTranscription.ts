/**
 * 语音输入的 main 侧（docs/specs/voice-input.md）：录音从 renderer 来，密钥只在这里用。
 * 录音和文字都不落盘、不写日志。
 */
import { systemPreferences } from "electron";
import type { DeepCodeTranscriptionResult } from "@zcode/shared";

const TRANSCRIBE_TIMEOUT_MS = 60_000;
/** 与网关上限一致（apps/gateway/src/transcribe.ts）；两分钟 Opus 约 0.5 MB。 */
const MAX_AUDIO_BYTES = 3 * 1024 * 1024;

/** macOS 首次使用时弹系统授权；其它平台由系统在打开设备时决定。 */
export async function requestMicrophone(): Promise<boolean> {
  if (process.platform !== "darwin") return true;
  const status = systemPreferences.getMediaAccessStatus("microphone");
  if (status === "granted") return true;
  if (status !== "not-determined") return false;
  return systemPreferences.askForMediaAccess("microphone");
}

export async function transcribeRecording(input: {
  fetchImpl: typeof fetch;
  gatewayBaseUrl: string;
  apiKey: string;
  audio: unknown;
  mimeType: unknown;
}): Promise<DeepCodeTranscriptionResult> {
  const { audio, mimeType } = input;
  const valid =
    audio instanceof ArrayBuffer &&
    audio.byteLength > 0 &&
    audio.byteLength <= MAX_AUDIO_BYTES &&
    typeof mimeType === "string" &&
    /^audio\/[\w.+-]+(;\s*codecs=[\w."-]+)?$/.test(mimeType);
  if (!valid) return { ok: false, code: "bad_request" };
  let response: Response;
  try {
    response = await input.fetchImpl(
      `${input.gatewayBaseUrl.replace(/\/+$/, "")}/audio/transcriptions`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${input.apiKey}`, "content-type": mimeType },
        body: audio,
        signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
      },
    );
  } catch {
    return { ok: false, code: "network_error" };
  }
  const body = (await response.json().catch(() => null)) as {
    text?: unknown;
    error?: { code?: unknown };
  } | null;
  if (response.ok && typeof body?.text === "string") return { ok: true, text: body.text };
  const code = body?.error?.code;
  return { ok: false, code: typeof code === "string" ? code : `http_${response.status}` };
}
