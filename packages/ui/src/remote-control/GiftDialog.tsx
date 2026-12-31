import { useState } from "react";
import { Gift } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog.js";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { nextGift, useRemoteControl } from "@/remote-control/remoteControl.js";
import { useSubscriptionStore } from "@/store/subscriptionStore.js";
import { refreshDeepCodeSubscription } from "@/subscription/DeepCodeAccount.js";

/** 站点送给这位客户的计划：点“领取”才生效。取消只在本次运行里收起，避免误点丢掉礼物。 */
export function GiftDialog() {
  const { intl, locale } = useZCodeIntl();
  const bridge = useOptionalPlatform()?.deepcode;
  const { notices } = useRemoteControl();
  const [hidden, setHidden] = useState<string[]>([]);
  const [state, setState] = useState<"idle" | "claiming" | "failed">("idle");
  const t = (id: string) => intl.formatMessage({ id });

  const gift = nextGift(notices, hidden);
  if (!bridge?.claimGift || !gift) return null;

  const hide = () => {
    setHidden((ids) => [...ids, gift.id]);
    setState("idle");
  };
  const claim = async () => {
    setState("claiming");
    const claimed = await bridge.claimGift!(gift.id).catch(() => false);
    if (!claimed) return setState("failed");
    hide();
    void toast(t("deepcode.gift.done"), { variant: "info" });
    void refreshDeepCodeSubscription(bridge, useSubscriptionStore.getState());
  };

  return (
    <AlertDialog open onOpenChange={(open) => !open && state !== "claiming" && hide()}>
      <AlertDialogContent data-testid="gift-dialog" data-notice-id={gift.id}>
        <AlertDialogHeader>
          <Gift className="size-6 text-primary" aria-hidden="true" />
          <AlertDialogTitle>{t("deepcode.gift.title")}</AlertDialogTitle>
          <AlertDialogDescription dir="auto">
            {locale.startsWith("ar") ? gift.text.ar : gift.text.en}
          </AlertDialogDescription>
          {state === "failed" ? (
            <p role="alert" className="text-ui-sm text-destructive">
              {t("deepcode.gift.failed")}
            </p>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={state === "claiming"}>{t("common.cancel")}</AlertDialogCancel>
          <Button type="button" disabled={state === "claiming"} onClick={() => void claim()}>
            {t(state === "claiming" ? "deepcode.gift.claiming" : "deepcode.gift.claim")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
