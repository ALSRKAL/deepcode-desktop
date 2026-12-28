import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ArrowRight, Layers, TrendingUp, X, Zap } from "lucide-react";
import { DesktopWindowControls } from "@/DesktopWindowControls.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { OccupationOnboardingVisual } from "@/onboarding/OccupationOnboardingVisual.js";
import { OnboardingMeshBackground } from "@/onboarding/OnboardingMeshBackground.js";
import { WelcomeModelScores } from "@/onboarding/WelcomeModelScores.js";
import {
  launchModelFor,
  shouldShowWelcome,
  visibleStage,
  WELCOME_VERSION,
  useWelcomeOpen,
  type WelcomeStage,
} from "@/onboarding/welcomeFlowState.js";
import { useZCodeStore } from "@/store/StoreProvider.js";
import { useSubscriptionStore } from "@/store/subscriptionStore.js";
import { useDeepCodeAuthState } from "@/subscription/DeepCodeAccount.js";
import { WHATS_NEW_VERSION } from "@/whats-new/whatsNewState.js";
import "@/onboarding/welcomeFlow.css";

const FACTS = [
  { id: "factContext", icon: Layers },
  { id: "factParallel", icon: Zap },
  { id: "factJump", icon: TrendingUp },
] as const;

const order = (value: number) => ({ "--welcome-order": value }) as CSSProperties;

/**
 * 首次打开的欢迎流程（docs/specs/welcome-flow.md）：欢迎 → 三步设置（没做过才出现）→ 新模型。
 * 旧引导只能从设置或快捷键手动打开，所以用户从未见过；这里按版本自动展示一次。
 */
export function WelcomeFlow({
  children,
  enabled,
  showWindowControls,
  isMacDesktop,
  isWindowsDesktop,
}: {
  children: ReactNode;
  enabled: boolean;
  showWindowControls: boolean;
  isMacDesktop?: boolean;
  isWindowsDesktop?: boolean;
}) {
  const { settings, update } = useSettings();
  const platform = usePlatform();
  const { intl } = useZCodeIntl();
  const t = (key: string, values?: Record<string, string>) =>
    intl.formatMessage({ id: `welcomeFlow.${key}` }, values);
  const setupOpen = useZCodeStore((state) => state.newUserOnboardingOpen);
  const setSetupOpen = useZCodeStore((state) => state.setNewUserOnboardingOpen);
  const auth = useDeepCodeAuthState(platform.deepcode);
  const snapshot = useSubscriptionStore((state) => state.snapshot);
  const [stage, setStage] = useState<WelcomeStage>("welcome");
  // 写设置失败也必须放用户进入应用；下次启动再展示一次即可。
  const [dismissed, setDismissed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const visible = !dismissed && shouldShowWelcome({ enabled, settings });
  const current = visibleStage(stage, setupOpen);
  const pageOpen = visible && current !== "setup";

  const finish = useCallback(() => {
    setDismissed(true);
    // 新用户从欢迎页开始，不需要再看一遍更新介绍。
    void update({
      welcomeSeenVersion: WELCOME_VERSION,
      whatsNewSeenVersion: WHATS_NEW_VERSION,
    }).catch((cause: unknown) => {
      logger.warn("[welcome-flow] 保存已读版本失败", { error: String(cause) });
    });
  }, [update]);

  useEffect(() => {
    useWelcomeOpen.setState(visible, true);
    return () => useWelcomeOpen.setState(false, true);
  }, [visible]);

  useEffect(() => {
    if (!pageOpen) return;
    headingRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (current === "welcome") setStage("model");
      else finish();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [current, finish, pageOpen]);

  if (!pageOpen) return <>{children}</>;

  const needsSetup = settings?.onboardingOccupation == null;
  const model = launchModelFor(snapshot?.models);
  const signedOut = Boolean(platform.deepcode) && !auth.signedIn;
  const offerPlans = auth.signedIn && snapshot !== null && !model.included;

  const openSetup = () => {
    setSetupOpen(true);
    setStage("setup");
  };
  const primary = signedOut
    ? { label: t("signIn"), run: () => void platform.deepcode?.startSignIn() }
    : offerPlans
      ? {
          label: t("viewPlans"),
          run: () => void platform.deepcode?.openPortal("/dashboard/billing"),
        }
      : {
          label: model.included ? t("startWith", { model: model.name }) : t("startNow"),
          run: () => {},
        };

  return (
    <main
      aria-label={t("title")}
      data-testid="welcome-flow"
      data-stage={current}
      className="relative flex h-dvh w-full min-h-0 flex-col overflow-hidden bg-background text-foreground"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-12 [app-region:drag]" />
      {showWindowControls ? (
        <div className="absolute end-1 top-1 z-30 mt-px me-px flex h-12 items-center px-2">
          <DesktopWindowControls />
        </div>
      ) : null}
      {current === "welcome" ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2 lg:gap-1 lg:p-1">
          <div className="flex min-h-0 flex-col overflow-y-auto px-6 py-16 sm:px-10">
            <div className="mx-auto my-auto w-full max-w-md">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="welcome-rise text-[clamp(28px,4vw,40px)] leading-tight font-semibold tracking-tight outline-none"
              >
                {t("title")}
              </h1>
              <p
                style={order(1)}
                className="welcome-rise mt-4 text-ui-lg leading-relaxed text-foreground-subtle"
              >
                {t("body")}
              </p>
              <div style={order(2)} className="welcome-rise mt-10 flex flex-col gap-2">
                <Button
                  data-testid="welcome-start"
                  className="h-11 rounded-xl px-5 text-ui-base"
                  onClick={() => (needsSetup ? openSetup() : setStage("model"))}
                >
                  {t("start")}
                  <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                </Button>
                {needsSetup ? (
                  <Button
                    variant="ghost"
                    data-testid="welcome-skip-setup"
                    className="h-10 rounded-xl text-ui-base text-foreground-subtle"
                    onClick={() => setStage("model")}
                  >
                    {t("skipSetup")}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
          <OccupationOnboardingVisual
            isMacDesktop={isMacDesktop}
            isWindowsDesktop={isWindowsDesktop}
          />
        </div>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {/* 光带固定在物理右侧；RTL 时镜像，让亮部留在图表一侧，不压在正文后面。 */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 rtl:-scale-x-100">
            <OnboardingMeshBackground />
          </div>
          <div className="relative z-10 flex h-full flex-col overflow-y-auto px-6 pt-16 pb-10 sm:px-12">
            <div className="mx-auto my-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-16">
              <div>
                <p className="welcome-rise welcome-accent text-ui-lg font-semibold">
                  {t("modelEyebrow")}
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  style={order(1)}
                  className="welcome-rise mt-2 text-[clamp(36px,6vw,72px)] leading-[1.05] font-semibold tracking-tight outline-none"
                >
                  <bdi>{model.name}</bdi>
                </h1>
                <p
                  style={order(2)}
                  className="welcome-rise mt-5 max-w-xl text-ui-xl leading-relaxed text-foreground"
                >
                  {t("modelTagline")}
                </p>
                <ul style={order(3)} className="welcome-rise mt-8 grid max-w-xl gap-3">
                  {FACTS.map(({ id, icon: Icon }) => (
                    <li key={id} className="flex items-start gap-3 text-ui-base leading-relaxed">
                      <Icon className="welcome-accent mt-1 size-4 shrink-0" aria-hidden="true" />
                      <span>{t(id)}</span>
                    </li>
                  ))}
                </ul>
                <div style={order(4)} className="welcome-rise mt-10 flex flex-wrap gap-3">
                  <Button
                    data-testid="welcome-finish"
                    className="h-11 rounded-xl px-6 text-ui-base"
                    onClick={() => {
                      primary.run();
                      finish();
                    }}
                  >
                    {primary.label}
                  </Button>
                  {signedOut || offerPlans ? (
                    <Button
                      variant="outline"
                      data-testid="welcome-later"
                      className="h-11 rounded-xl px-5 text-ui-base"
                      onClick={finish}
                    >
                      {t(signedOut ? "later" : "continueFree")}
                    </Button>
                  ) : null}
                </div>
              </div>
              <div style={order(2)} className="welcome-rise">
                <WelcomeModelScores model={model.name} />
              </div>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("close")}
            title={t("close")}
            className={cn(
              // macOS 红绿灯固定在物理左上角；其他平台的自绘窗控在 end 侧。
              "absolute top-3 z-30 size-9 rounded-xl text-foreground-subtle [app-region:no-drag]",
              isMacDesktop ? "[right:0.75rem]" : "start-3",
            )}
            onClick={finish}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
    </main>
  );
}
