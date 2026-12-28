/** Composer notice while credits are used up and a paid model is selected (docs/specs/out-of-credits.md). */
import { TriangleAlert } from "lucide-react";
import type { ModelSelectionView } from "@zcode/services";
import { Button } from "@/components/ui/button.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import {
  deepCodeModelInfo,
  deepCodeModelRank,
  isDeepCodeProviderId,
  isPaidDeepCodeModel,
} from "@/lib/deepcodeModels.js";
import { paidLockOf } from "@/store/subscriptionStore.js";
import { portalPathFromRenewUrl, useSubscriptionViewState } from "@/subscription/SubscriptionHud.js";

/** The strongest free model this account can use now, or null. */
export function firstFreeModel(
  view: ModelSelectionView | null | undefined,
): { providerId: string; modelId: string } | null {
  const free = (view?.providers ?? [])
    .filter((provider) => isDeepCodeProviderId(provider.providerId))
    .flatMap((provider) =>
      provider.models.map(({ modelId }) => ({ providerId: provider.providerId, modelId })),
    )
    .filter(({ modelId }) => deepCodeModelInfo(modelId) && !isPaidDeepCodeModel(modelId));
  free.sort((a, b) => deepCodeModelRank(a.modelId) - deepCodeModelRank(b.modelId));
  return free[0] ?? null;
}

export function PaidModelsNotice({
  provider,
  model,
  modelSelectionView,
  onSelectModel,
}: {
  provider: string | undefined;
  model: string | undefined;
  modelSelectionView: ModelSelectionView | null | undefined;
  onSelectModel: (provider: string, model: string) => void;
}) {
  const { intl, locale } = useZCodeIntl();
  const bridge = usePlatform().deepcode;
  const { store, snapshot } = useSubscriptionViewState();
  const paidLock = paidLockOf(store);
  if (!paidLock || !snapshot || !provider || !model) return null;
  if (!isDeepCodeProviderId(provider) || !isPaidDeepCodeModel(model)) return null;
  const free = firstFreeModel(modelSelectionView);
  const until = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    numberingSystem: "latn",
  }).format(new Date(snapshot.period.expiresAt));
  return (
    <div
      role="status"
      data-testid="paid-models-notice"
      className="mb-2 flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-ui-base text-foreground"
    >
      <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-60">
        {intl.formatMessage(
          { id: "deepcode.paidLock.notice" },
          { model: deepCodeModelInfo(model)?.name ?? model, date: until },
        )}
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {free ? (
          <Button type="button" size="sm" onClick={() => onSelectModel(free.providerId, free.modelId)}>
            {intl.formatMessage(
              { id: "deepcode.paidLock.useFree" },
              { model: deepCodeModelInfo(free.modelId)?.name ?? free.modelId },
            )}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void bridge?.openPortal(portalPathFromRenewUrl(paidLock.renewUrl))}
        >
          {intl.formatMessage({ id: "deepcode.lock.action.renew" })}
        </Button>
      </div>
    </div>
  );
}
