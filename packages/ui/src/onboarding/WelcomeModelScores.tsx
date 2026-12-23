import type { CSSProperties } from "react";
import { cn } from "@/components/lib/utils.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { LAUNCH_SCORE, RIVAL_SCORES } from "@/onboarding/welcomeFlowState.js";

/** 模型页的得分对比：零基线条形 + 直接标注数值，不只靠颜色区分。 */
export function WelcomeModelScores({ model }: { model: string }) {
  const { intl } = useZCodeIntl();
  const rows = [{ name: model, score: LAUNCH_SCORE }, ...RIVAL_SCORES];
  return (
    <figure className="w-full rounded-2xl border border-border bg-background/70 p-6 text-foreground shadow-xl/10 backdrop-blur-xl sm:p-8">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-ui-lg font-semibold" dir="ltr">
          {intl.formatMessage({ id: "welcomeFlow.chartTitle" })}
        </span>
        <span className="text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: "welcomeFlow.chartHint" })}
        </span>
      </figcaption>
      <ul className="mt-6 grid gap-4">
        {rows.map((row, index) => {
          const lead = index === 0;
          return (
            <li key={row.name} style={{ "--welcome-order": index } as CSSProperties}>
              <div
                className={cn(
                  "flex items-baseline justify-between gap-3 text-ui-base",
                  lead ? "font-semibold" : "text-foreground-subtle",
                )}
              >
                <bdi>{row.name}</bdi>
                <span className={cn("tabular-nums", lead && "welcome-accent text-ui-xl")}>
                  {row.score}
                </span>
              </div>
              <div
                aria-hidden="true"
                className={cn(
                  "mt-1.5 overflow-hidden rounded-full bg-surface-hover",
                  lead ? "h-3" : "h-2",
                )}
              >
                <div
                  className={cn(
                    "welcome-bar h-full rounded-full",
                    lead ? "welcome-bar-lead" : "bg-foreground-subtlest/60",
                  )}
                  style={{ width: `${(row.score / LAUNCH_SCORE) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-ui-sm leading-relaxed text-foreground-subtle">
        {intl.formatMessage({ id: "welcomeFlow.source" })}
      </p>
    </figure>
  );
}
