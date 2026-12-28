import type { DeepCodeAccountBridge } from "@zcode/shared";
import { SILENCE_LEVEL, startVoiceRecorder, type VoiceRecorder } from "./voiceRecorder.js";

export const MAX_RECORDING_MS = 120_000;

export type VoiceInputPhase = "idle" | "starting" | "recording" | "transcribing";
export type VoiceInputProblem =
  | "signedOut"
  | "microphoneBlocked"
  | "noMicrophone"
  | "nothingHeard"
  | "limit"
  | "network"
  | "unavailable";

export interface VoiceInputState {
  phase: VoiceInputPhase;
  startedAt: number;
}

export type VoiceInputBridge = Pick<DeepCodeAccountBridge, "getAuthState"> &
  Required<Pick<DeepCodeAccountBridge, "requestMicrophone" | "transcribe">>;

interface VoiceInputDeps {
  bridge: VoiceInputBridge;
  onState: (state: VoiceInputState) => void;
  onText: (text: string) => void;
  onProblem: (problem: VoiceInputProblem) => void;
  startRecorder?: () => Promise<VoiceRecorder>;
}

export function problemFromMicrophoneError(error: unknown): VoiceInputProblem {
  const name = error instanceof Error ? error.name : "";
  return name === "NotFoundError" || name === "NotReadableError" || name === "OverconstrainedError"
    ? "noMicrophone"
    : "microphoneBlocked";
}

export function problemFromTranscriptionCode(code: string): VoiceInputProblem {
  if (code === "signed_out" || code === "invalid_api_key" || code === "key_revoked") {
    return "signedOut";
  }
  if (code === "rate_limited" || code === "quota_exhausted" || code === "subscription_expired") {
    return "limit";
  }
  return code === "network_error" ? "network" : "unavailable";
}

/**
 * 语音输入状态机（docs/specs/voice-input.md）。每次开始或取消都会换一个 run；异步结果回来时
 * run 已变就丢弃，因此取消、切换会话或卸载之后，文字不会再落进别的输入框。
 */
export class VoiceInputController {
  #run = 0;
  #recorder: VoiceRecorder | null = null;
  #limit: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: VoiceInputDeps) {}

  /** 当前音量（0–1）。 */
  readonly level = (): number => this.#recorder?.level() ?? 0;

  readonly cancel = (): void => {
    this.#run += 1;
    this.#recorder?.cancel();
    this.#settle();
  };

  readonly start = async (): Promise<void> => {
    const run = ++this.#run;
    const { bridge, onState } = this.deps;
    onState({ phase: "starting", startedAt: 0 });
    let problem: VoiceInputProblem;
    try {
      if (!(await bridge.getAuthState()).signedIn) {
        problem = "signedOut";
      } else if (!(await bridge.requestMicrophone())) {
        problem = "microphoneBlocked";
      } else {
        const recorder = await (this.deps.startRecorder ?? startVoiceRecorder)();
        if (this.#run !== run) return recorder.cancel();
        this.#recorder = recorder;
        this.#limit = setTimeout(() => void this.finish(), MAX_RECORDING_MS);
        onState({ phase: "recording", startedAt: Date.now() });
        return;
      }
    } catch (error) {
      problem = problemFromMicrophoneError(error);
    }
    if (this.#run !== run) return;
    this.#settle();
    this.deps.onProblem(problem);
  };

  readonly finish = async (): Promise<void> => {
    const recorder = this.#recorder;
    if (!recorder) return;
    const run = this.#run;
    this.#recorder = null;
    clearTimeout(this.#limit);
    this.deps.onState({ phase: "transcribing", startedAt: 0 });
    const result = await this.#transcribe(recorder, run).catch(() => ({
      problem: "unavailable" as const,
    }));
    if (this.#run !== run) return;
    this.#settle();
    if ("text" in result) this.deps.onText(result.text);
    else this.deps.onProblem(result.problem);
  };

  async #transcribe(
    recorder: VoiceRecorder,
    run: number,
  ): Promise<{ text: string } | { problem: VoiceInputProblem }> {
    const { audio, mimeType, peakLevel } = await recorder.finish();
    // 已取消的录音不再上传；静音也不上传（模型会给静音编造文字）。
    if (this.#run !== run || peakLevel < SILENCE_LEVEL) return { problem: "nothingHeard" };
    const result = await this.deps.bridge.transcribe(audio, mimeType);
    if (!result.ok) return { problem: problemFromTranscriptionCode(result.code) };
    return result.text ? { text: result.text } : { problem: "nothingHeard" };
  }

  #settle(): void {
    clearTimeout(this.#limit);
    this.#recorder = null;
    this.deps.onState({ phase: "idle", startedAt: 0 });
  }
}
