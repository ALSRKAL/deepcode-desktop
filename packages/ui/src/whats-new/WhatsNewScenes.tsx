import { useState, type ReactNode } from "react";
import {
  CheckIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  MicIcon,
  MousePointer2Icon,
  PresentationIcon,
} from "lucide-react";
import { EffortSlider } from "@/chat-input-toolbar/EffortSlider.js";
import { thoughtLevelLabelId } from "@/chat-input-toolbar/thoughtLevelOptions.js";
import { cn } from "@/components/lib/utils.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { VoiceLevelMeter } from "@/voice-input/VoiceLevelMeter.js";
import { useSceneStep } from "./useSceneStep.js";
import type { WhatsNewSlide } from "./whatsNewState.js";

/** 场景里的小窗口：和应用自身的卡片同一套表面与圆角。 */
function SceneWindow({
  title,
  className,
  children,
}: {
  title: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-popover-border bg-popover shadow-md",
        className,
      )}
    >
      <div className="flex h-8 items-center gap-1.5 border-b border-border px-3">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="size-2 rounded-full bg-foreground/15" />
        ))}
        <span className="ms-2 truncate text-ui-sm text-foreground-subtle">{title}</span>
      </div>
      {children}
    </div>
  );
}

function SceneCursor({ x, y, pressed }: { x: number; y: number; pressed: boolean }) {
  return (
    <span
      className="absolute top-0 [left:0] transition-transform duration-700 ease-out"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <MousePointer2Icon
        className={cn(
          "size-5 fill-foreground text-background transition-transform duration-150",
          pressed && "scale-75",
        )}
      />
    </span>
  );
}

const BROWSER_TIMELINE = [700, 1600, 1800, 2700, 2900, 3800] as const;

/** 代理打开项目网页，点两下按钮，看到购物车变化。 */
function BrowserScene() {
  const { intl } = useZCodeIntl();
  const step = useSceneStep(BROWSER_TIMELINE);
  const count = step >= 5 ? 2 : step >= 3 ? 1 : 0;
  const pressed = step === 2 || step === 4;
  return (
    <SceneWindow title={<bdi dir="ltr">localhost:3000</bdi>} className="relative w-80">
      <div className="flex h-36 flex-col items-center justify-center gap-4" dir="ltr">
        <span className="text-ui-lg font-medium text-foreground tabular-nums" dir="auto">
          {intl.formatMessage({ id: "whatsNew.scene.cart" }, { count })}
        </span>
        <span
          className={cn(
            "rounded-lg bg-[#0891b2] px-4 py-2 text-ui-base text-white transition-transform duration-150",
            pressed && "scale-95",
          )}
        >
          {intl.formatMessage({ id: "whatsNew.scene.addToCart" })}
        </span>
        <SceneCursor x={step >= 1 ? 172 : 268} y={step >= 1 ? 138 : 60} pressed={pressed} />
      </div>
    </SceneWindow>
  );
}

const CALCULATOR_TIMELINE = [900, 1700, 2500, 3300, 3900] as const;
const CALCULATOR_KEYS = ["7", "8", "9", "×", "4", "5", "6", "="] as const;
const CALCULATOR_PRESSES = ["", "7", "×", "6", "=", ""] as const;
const CALCULATOR_DISPLAY = ["", "7", "7 ×", "7 × 6", "42", "42"] as const;

/** 代理使用电脑上的计算器。 */
function ComputerScene() {
  const { intl } = useZCodeIntl();
  const step = useSceneStep(CALCULATOR_TIMELINE);
  return (
    <SceneWindow title={intl.formatMessage({ id: "whatsNew.scene.calculator" })} className="w-60">
      <div className="p-3" dir="ltr">
        <div className="mb-3 flex h-10 items-center justify-end rounded-lg bg-surface px-3 text-ui-xl font-medium text-foreground tabular-nums">
          {CALCULATOR_DISPLAY[step]}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {CALCULATOR_KEYS.map((key) => (
            <span
              key={key}
              className={cn(
                "flex h-9 items-center justify-center rounded-lg text-ui-base transition-[transform,background-color,color] duration-200",
                CALCULATOR_PRESSES[step] === key
                  ? "scale-95 bg-[#0891b2] text-white"
                  : "bg-surface text-foreground",
              )}
            >
              {key}
            </span>
          ))}
        </div>
      </div>
    </SceneWindow>
  );
}

const FILES_TIMELINE = [300, 1000, 1700, 3000] as const;
const FILES = [
  { name: "contract.docx", icon: FileTextIcon, action: "whatsNew.scene.word" },
  { name: "sales.xlsx", icon: FileSpreadsheetIcon, action: "whatsNew.scene.excel" },
  { name: "pitch.pptx", icon: PresentationIcon, action: "whatsNew.scene.slides" },
] as const;

/** 代理逐个处理办公文件。 */
function FilesScene() {
  const { intl } = useZCodeIntl();
  const step = useSceneStep(FILES_TIMELINE);
  return (
    <ul className="flex w-80 flex-col gap-2.5">
      {FILES.map(({ name, icon: Icon, action }, index) => (
        <li
          key={name}
          className={cn(
            "flex items-center gap-3 rounded-xl border border-popover-border bg-popover p-3 shadow-md transition-[opacity,transform] duration-300 ease-out",
            step > index ? "opacity-100" : "translate-y-3 opacity-0",
          )}
        >
          <Icon className="size-5 shrink-0 text-foreground-subtle" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-ui-base text-foreground">
              <bdi>{name}</bdi>
            </span>
            <span className="block truncate text-ui-sm text-foreground-subtle">
              {intl.formatMessage({ id: action })}
            </span>
          </span>
          <CheckIcon
            className={cn(
              "size-4 shrink-0 text-success transition-[opacity,scale] duration-200",
              step > index + 1 || step === FILES_TIMELINE.length
                ? "opacity-100"
                : "scale-50 opacity-0",
            )}
          />
        </li>
      ))}
    </ul>
  );
}

const VOICE_TIMELINE = [2400, 3000] as const;

/** 演示用的说话音量：几个不同周期叠加，看起来像真实语音的起伏。 */
function demoVoiceLevel(): number {
  const seconds = performance.now() / 1000;
  return Math.abs(Math.sin(seconds * 9) * Math.sin(seconds * 2.3)) * 0.14 + 0.004;
}

function VoiceScene() {
  const { intl } = useZCodeIntl();
  const step = useSceneStep(VOICE_TIMELINE);
  const [startedAt] = useState(() => Date.now());
  return (
    <div className="flex h-28 w-96 max-w-full flex-col justify-between rounded-2xl border border-popover-border bg-popover p-3 shadow-md">
      <span
        className={cn(
          "text-ui-base text-foreground transition-opacity duration-300",
          step < 2 && "opacity-0",
        )}
      >
        {intl.formatMessage({ id: "whatsNew.scene.dictated" })}
      </span>
      <span className="flex h-7 items-center justify-end gap-2">
        {step === 0 ? (
          <VoiceLevelMeter level={demoVoiceLevel} startedAt={startedAt} />
        ) : (
          <MicIcon className="size-4 text-foreground" />
        )}
      </span>
    </div>
  );
}

const EFFORT_TIMELINE = [900, 1900, 2900] as const;
const EFFORT_LEVELS = ["low", "medium", "high", "max"] as const;

/** 真正的滑块组件，自己逐级往上走；用户也可以直接拖。 */
function EffortScene() {
  const { intl } = useZCodeIntl();
  const step = useSceneStep(EFFORT_TIMELINE);
  const [chosen, setChosen] = useState<number | null>(null);
  const index = chosen ?? step;
  const labelId = thoughtLevelLabelId(EFFORT_LEVELS[index] ?? "max");
  const label = labelId ? intl.formatMessage({ id: labelId }) : "";
  return (
    <div className="w-80 rounded-2xl border border-popover-border bg-popover p-4 shadow-md">
      <span className="flex items-center justify-between text-ui-base">
        <span className="text-foreground-subtle">
          {intl.formatMessage({ id: "whatsNew.scene.effort" })}
        </span>
        <span className="text-foreground">{label}</span>
      </span>
      <EffortSlider
        index={index}
        count={EFFORT_LEVELS.length}
        label={intl.formatMessage({ id: "whatsNew.scene.effort" })}
        valueText={label}
        onIndexChange={setChosen}
      />
    </div>
  );
}

export const WHATS_NEW_SCENES: Record<WhatsNewSlide, () => ReactNode> = {
  browser: BrowserScene,
  computer: ComputerScene,
  files: FilesScene,
  voice: VoiceScene,
  effort: EffortScene,
};
