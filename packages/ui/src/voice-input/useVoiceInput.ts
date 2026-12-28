import { useEffect, useRef, useState } from "react";
import {
  VoiceInputController,
  type VoiceInputBridge,
  type VoiceInputProblem,
  type VoiceInputState,
} from "./voiceInputController.js";

/** 把状态机接到 React；scope（会话标识）变化或卸载时取消录音。 */
export function useVoiceInput(params: {
  bridge: VoiceInputBridge;
  scope: string | null;
  onText: (text: string) => void;
  onProblem: (problem: VoiceInputProblem) => void;
}) {
  const { bridge, scope } = params;
  const callbacks = useRef(params);
  callbacks.current = params;
  const [state, setState] = useState<VoiceInputState>({ phase: "idle", startedAt: 0 });
  const [controller] = useState(
    () =>
      new VoiceInputController({
        bridge,
        onState: setState,
        onText: (text) => callbacks.current.onText(text),
        onProblem: (problem) => callbacks.current.onProblem(problem),
      }),
  );
  useEffect(() => controller.cancel, [controller, scope]);
  return { ...state, controller };
}
