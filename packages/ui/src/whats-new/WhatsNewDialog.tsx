import { useCallback, useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { OnboardingMeshBackground } from "@/onboarding/OnboardingMeshBackground.js";
import { prefersReducedMotion } from "./useSceneStep.js";
import { WHATS_NEW_SCENES } from "./WhatsNewScenes.js";
import {
  shouldShowWhatsNew,
  SLIDE_MS,
  useWhatsNewOpen,
  WHATS_NEW_SLIDES,
  WHATS_NEW_VERSION,
} from "./whatsNewState.js";

/** 更新后第一次打开时的新功能介绍（docs/specs/whats-new.md）。 */
export function WhatsNewDialog({ enabled }: { enabled: boolean }) {
  const { settings, update } = useSettings();
  // 保存失败也不能反复挡住用户：本次运行内关闭即关闭。
  const [dismissed, setDismissed] = useState(false);
  const open = !dismissed && shouldShowWhatsNew({ enabled, settings });

  useEffect(() => {
    useWhatsNewOpen.setState(open, true);
    return () => useWhatsNewOpen.setState(false, true);
  }, [open]);

  const finish = useCallback(() => {
    setDismissed(true);
    void update({ whatsNewSeenVersion: WHATS_NEW_VERSION }).catch((cause: unknown) => {
      logger.warn("[whats-new] 保存已读版本失败", { error: String(cause) });
    });
  }, [update]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && finish()}>
      <DialogContent
        data-testid="whats-new"
        showCloseButton={false}
        className="max-w-2xl gap-0 overflow-hidden p-0"
      >
        <WhatsNewSlides onFinish={finish} />
      </DialogContent>
    </Dialog>
  );
}

function WhatsNewSlides({ onFinish }: { onFinish: () => void }) {
  const { intl } = useZCodeIntl();
  const t = (key: string) => intl.formatMessage({ id: `whatsNew.${key}` });
  const [index, setIndex] = useState(0);
  const [autoplay, setAutoplay] = useState(() => !prefersReducedMotion());
  const [hovered, setHovered] = useState(false);
  const last = index === WHATS_NEW_SLIDES.length - 1;
  const slide = WHATS_NEW_SLIDES[index] ?? WHATS_NEW_SLIDES[0];
  const Scene = WHATS_NEW_SCENES[slide];
  const running = autoplay && !hovered && !last;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setIndex((current) => current + 1), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, running]);

  const show = (next: number) => {
    setAutoplay(false);
    setIndex(Math.min(Math.max(next, 0), WHATS_NEW_SLIDES.length - 1));
  };

  return (
    <div
      data-slide={slide}
      onKeyDown={(event) => {
        // 滑块自己要用方向键。
        if (event.target instanceof HTMLInputElement) return;
        const forward = document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight";
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          show(index + (event.key === forward ? 1 : -1));
        }
      }}
    >
      <div
        className="relative flex h-72 items-center justify-center overflow-hidden px-6"
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setAutoplay(false)}
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <OnboardingMeshBackground />
        </div>
        {/* key 让每一幕从头播放。 */}
        <div
          key={slide}
          className="relative z-10 flex justify-center duration-300 animate-in fade-in-0"
        >
          <Scene />
        </div>
      </div>
      <div className="p-6">
        <div aria-live="polite" className="min-h-24">
          <DialogTitle className="text-ui-xl font-semibold">{t(`${slide}.title`)}</DialogTitle>
          <DialogDescription className="mt-2">{t(`${slide}.body`)}</DialogDescription>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="flex items-center">
            {WHATS_NEW_SLIDES.map((id, position) => (
              <button
                key={id}
                type="button"
                aria-label={t(`${id}.title`)}
                aria-current={position === index ? "step" : undefined}
                onClick={() => show(position)}
                className="group flex h-6 cursor-pointer items-center px-1 outline-none"
              >
                <span
                  className={cn(
                    "h-1.5 rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring",
                    position === index
                      ? "w-6 bg-foreground"
                      : "w-1.5 bg-foreground/25 group-hover:bg-foreground/50",
                  )}
                />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {last ? null : (
              <Button variant="ghost" className="h-9 px-4 text-ui-base" onClick={onFinish}>
                {t("skip")}
              </Button>
            )}
            <Button
              autoFocus
              data-testid="whats-new-next"
              className="h-9 px-5 text-ui-base"
              onClick={() => (last ? onFinish() : show(index + 1))}
            >
              {t(last ? "start" : "next")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
