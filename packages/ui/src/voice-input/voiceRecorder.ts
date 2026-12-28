/** 语音输入的录音器（docs/specs/voice-input.md）：只负责麦克风、音量和编码，不碰 UI。 */
const PREFERRED_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
/** Opus 语音 32 kbps 足够识别；两分钟约 480 KB。 */
const AUDIO_BITS_PER_SECOND = 32_000;
/** 低于该均方根音量视为没有说话：语音模型会给静音编造文字，所以不上传。 */
export const SILENCE_LEVEL = 0.008;

export interface VoiceRecording {
  audio: ArrayBuffer;
  mimeType: string;
  /** 录音期间出现过的最大音量（0–1）。 */
  peakLevel: number;
}

export interface VoiceRecorder {
  /** 当前音量（0–1），供波形读取。 */
  level(): number;
  finish(): Promise<VoiceRecording>;
  cancel(): void;
}

export function rootMeanSquare(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

export async function startVoiceRecorder(): Promise<VoiceRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const context = new AudioContext();
  const release = () => {
    clearInterval(meter);
    for (const track of stream.getTracks()) track.stop();
    void context.close().catch(() => undefined);
  };
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let level = 0;
  let peakLevel = 0;
  // 用定时器而不是 rAF：窗口被遮挡时 rAF 会停，峰值就会漏掉真实说话声。
  const meter = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    level = rootMeanSquare(samples);
    peakLevel = Math.max(peakLevel, level);
  }, 50);

  try {
    const mimeType = PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    const chunks: Blob[] = [];
    recorder.addEventListener("dataavailable", (event) => chunks.push(event.data));
    const stopped = new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
    });
    recorder.start();
    const stop = () => {
      if (recorder.state !== "inactive") recorder.stop();
    };
    return {
      level: () => level,
      async finish() {
        stop();
        await stopped;
        release();
        const blob = new Blob(chunks, { type: recorder.mimeType });
        return { audio: await blob.arrayBuffer(), mimeType: recorder.mimeType, peakLevel };
      },
      cancel() {
        stop();
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
