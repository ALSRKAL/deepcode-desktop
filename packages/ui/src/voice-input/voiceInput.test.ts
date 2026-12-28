import { describe, expect, it, vi } from "vitest";
import {
  problemFromMicrophoneError,
  problemFromTranscriptionCode,
  VoiceInputController,
  type VoiceInputBridge,
} from "./voiceInputController.js";
import { formatElapsed } from "./VoiceLevelMeter.js";
import { rootMeanSquare } from "./voiceRecorder.js";

function setup(options: { peakLevel?: number; bridge?: Partial<VoiceInputBridge> } = {}) {
  const peakLevel = options.peakLevel ?? 0.2;
  const transcribe = vi.fn(async () => ({ ok: true as const, text: "افتح ملف README" }));
  const recorder = {
    level: () => peakLevel,
    finish: async () => ({ audio: new ArrayBuffer(4), mimeType: "audio/webm", peakLevel }),
    cancel: vi.fn(),
  };
  const startRecorder = vi.fn(async () => recorder);
  const phases: string[] = [];
  const onText = vi.fn();
  const onProblem = vi.fn();
  const voice = new VoiceInputController({
    bridge: {
      getAuthState: async () => ({ signedIn: true }),
      requestMicrophone: async () => true,
      transcribe,
      ...options.bridge,
    } as VoiceInputBridge,
    onState: (state) => phases.push(state.phase),
    onText,
    onProblem,
    startRecorder,
  });
  return { voice, transcribe, recorder, startRecorder, phases, onText, onProblem };
}

describe("voice input", () => {
  it("records, then hands over the text", async () => {
    const { voice, phases, onText } = setup();
    await voice.start();
    await voice.finish();
    expect(phases).toEqual(["starting", "recording", "transcribing", "idle"]);
    expect(onText).toHaveBeenCalledWith("افتح ملف README");
  });

  it("does not send silence", async () => {
    const { voice, transcribe, onProblem } = setup({ peakLevel: 0.001 });
    await voice.start();
    await voice.finish();
    expect(transcribe).not.toHaveBeenCalled();
    expect(onProblem).toHaveBeenCalledWith("nothingHeard");
  });

  it("asks to sign in before using the microphone", async () => {
    const getAuthState = (async () => ({ signedIn: false })) as VoiceInputBridge["getAuthState"];
    const { voice, startRecorder, onProblem } = setup({ bridge: { getAuthState } });
    await voice.start();
    expect(startRecorder).not.toHaveBeenCalled();
    expect(onProblem).toHaveBeenCalledWith("signedOut");
  });

  it("a cancelled recording is released and its late answer dropped", async () => {
    let answer: (value: { ok: true; text: string }) => void = () => {};
    const transcribe = vi.fn(
      () => new Promise<{ ok: true; text: string }>((resolve) => (answer = resolve)),
    );
    const { voice, recorder, onText, onProblem } = setup({ bridge: { transcribe } });
    await voice.start();
    voice.cancel();
    expect(recorder.cancel).toHaveBeenCalledOnce();

    await voice.start();
    const finished = voice.finish();
    await vi.waitFor(() => expect(transcribe).toHaveBeenCalled());
    voice.cancel();
    answer({ ok: true, text: "late" });
    await finished;
    expect(onText).not.toHaveBeenCalled();
    expect(onProblem).not.toHaveBeenCalled();
  });

  it("explains what went wrong", () => {
    const microphone = (name: string) => problemFromMicrophoneError(new DOMException("", name));
    expect(microphone("NotAllowedError")).toBe("microphoneBlocked");
    expect(microphone("NotFoundError")).toBe("noMicrophone");
    expect(problemFromTranscriptionCode("rate_limited")).toBe("limit");
    expect(problemFromTranscriptionCode("network_error")).toBe("network");
    expect(problemFromTranscriptionCode("upstream_unavailable")).toBe("unavailable");
  });

  it("measures sound and time", () => {
    expect(rootMeanSquare(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5);
    expect(formatElapsed(67_400)).toBe("1:07");
  });
});
