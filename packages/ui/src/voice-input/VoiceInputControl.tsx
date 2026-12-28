import { memo, useCallback, useEffect, useRef } from "react";
import { CheckIcon, MicIcon, XIcon } from "lucide-react";
import { TID_V4_COMPOSER_VOICE } from "@zcode/shared";
import { Button } from "@/components/ui/button.js";
import { Spinner } from "@/components/ui/spinner.js";
import { toast } from "@/components/ui/toast.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { useRemotelyOff } from "@/remote-control/remoteControl.js";
import { isShortcutRecordingActive, matchesShortcutBinding } from "@/shortcuts/bindings.js";
import {
  useEffectiveShortcutBindings,
  useShortcutCommandLabel,
} from "@/shortcuts/useShortcutBindings.js";
import { useVoiceInput } from "./useVoiceInput.js";
import type { VoiceInputBridge, VoiceInputProblem } from "./voiceInputController.js";
import { VoiceLevelMeter } from "./VoiceLevelMeter.js";

const PROBLEM_TOAST_MS = 6_000;

interface VoiceInputControlProps {
  scope: string | null;
  disabled: boolean;
  onText: (text: string) => void;
}

/** 只有桌面端提供账号桥；手机页和纯 Web 没有，直接不渲染。 */
function VoiceInputControlImpl(props: VoiceInputControlProps) {
  const bridge = useOptionalPlatform()?.deepcode;
  const off = useRemotelyOff("voice-input");
  if (off || !bridge?.transcribe || !bridge.requestMicrophone) return null;
  return <VoiceInputControlMounted {...props} bridge={bridge as VoiceInputBridge} />;
}

/** 分屏时会有多个输入框：快捷键只作用于正在使用的那个，否则作用于第一个可见的。 */
function ownsShortcut(own: HTMLElement | null): boolean {
  const controls = [...document.querySelectorAll<HTMLElement>("[data-voice-input]")].filter(
    (control) => control.offsetParent !== null,
  );
  const active = controls.find((control) =>
    control.closest("form")?.contains(document.activeElement),
  );
  return own !== null && (active ?? controls[0]) === own;
}

function VoiceInputControlMounted({
  bridge,
  scope,
  disabled,
  onText,
}: VoiceInputControlProps & { bridge: VoiceInputBridge }) {
  const { intl } = useZCodeIntl();
  const root = useRef<HTMLSpanElement>(null);
  const bindings = useEffectiveShortcutBindings().voiceInput;
  const shortcut = useShortcutCommandLabel("voiceInput");
  const onProblem = useCallback(
    (problem: VoiceInputProblem) =>
      void toast(intl.formatMessage({ id: `chat.voice.problem.${problem}` }), {
        variant: "warning",
        durationMs: PROBLEM_TOAST_MS,
        dedupeKey: "voice-input",
      }),
    [intl],
  );
  const { phase, startedAt, controller } = useVoiceInput({ bridge, scope, onText, onProblem });
  const { level, start, finish, cancel } = controller;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || isShortcutRecordingActive()) return;
      // Escape 在捕获阶段截住：取消录音不能同时停掉正在运行的任务。
      if (event.key === "Escape" && phase !== "idle") {
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      if (!bindings?.some((binding) => matchesShortcutBinding(event, binding))) return;
      if (!ownsShortcut(root.current)) return;
      event.preventDefault();
      event.stopPropagation();
      if (phase === "recording") void finish();
      else if (phase === "idle" && !disabled) void start();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [bindings, cancel, disabled, finish, phase, start]);

  const startLabel = intl.formatMessage({ id: "chat.voice.start" });
  const finishLabel = intl.formatMessage({ id: "chat.voice.finish" });
  const cancelLabel = intl.formatMessage({ id: "chat.voice.cancel" });
  const busy = phase === "transcribing";

  return (
    <span
      ref={root}
      data-voice-input={phase}
      data-testid={TID_V4_COMPOSER_VOICE}
      className="flex shrink-0 items-center"
    >
      {phase === "idle" || phase === "starting" ? (
        <ControlHintTooltip title={startLabel} shortcut={shortcut}>
          <Button
            type="button"
            variant="ghost"
            size="icon-md"
            disabled={disabled || phase === "starting"}
            onClick={() => void start()}
            aria-label={startLabel}
          >
            <MicIcon className="size-4" />
          </Button>
        </ControlHintTooltip>
      ) : (
        <span
          role="group"
          aria-label={intl.formatMessage({ id: "chat.voice.recording" })}
          className="flex h-7 items-center gap-1.5 rounded-full border border-border bg-surface px-1"
        >
          <ControlHintTooltip title={cancelLabel} shortcut="Esc">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              onClick={cancel}
              aria-label={cancelLabel}
            >
              <XIcon className="size-4" />
            </Button>
          </ControlHintTooltip>
          {busy ? (
            <span
              role="status"
              className="flex items-center gap-2 pe-2 text-ui-sm text-foreground-subtle"
            >
              <Spinner className="size-4" />
              {intl.formatMessage({ id: "chat.voice.transcribing" })}
            </span>
          ) : (
            <>
              <VoiceLevelMeter level={level} startedAt={startedAt} />
              <ControlHintTooltip title={finishLabel} shortcut={shortcut}>
                <Button
                  type="button"
                  size="icon-sm"
                  className="rounded-full bg-brand text-foreground-inverse hover:bg-brand/80"
                  onClick={() => void finish()}
                  aria-label={finishLabel}
                >
                  <CheckIcon className="size-4" />
                </Button>
              </ControlHintTooltip>
            </>
          )}
        </span>
      )}
    </span>
  );
}

export const VoiceInputControl = memo(VoiceInputControlImpl);
