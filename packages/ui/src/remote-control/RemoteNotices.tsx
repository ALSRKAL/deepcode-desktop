import { useState } from "react";
import { Info, Sparkles, TriangleAlert, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import {
  closeNotice,
  nextNotice,
  readClosedNotices,
  useRemoteControl,
} from "@/remote-control/remoteControl.js";

/** 站点的公告，或“改进已就绪”。同一时间只占一个位置，永远可以关掉。 */
export function RemoteNotices() {
  const { intl, locale } = useZCodeIntl();
  const bridge = useOptionalPlatform()?.deepcode;
  const { notices, readyUpdate } = useRemoteControl();
  const [closed, setClosed] = useState(() => readClosedNotices(localStorage));
  const [laterId, setLaterId] = useState<string | null>(null);
  const inLocale = (text: { ar: string; en: string }) => (locale.startsWith("ar") ? text.ar : text.en);

  const notice = nextNotice(notices, closed);
  const update = readyUpdate && readyUpdate.id !== laterId ? readyUpdate : null;
  if (!bridge || (!notice && !update)) return null;

  const warning = notice?.tone === "warning";
  const Icon = notice ? (warning ? TriangleAlert : Info) : Sparkles;
  const close = () =>
    notice ? setClosed(closeNotice(localStorage, notice.id)) : setLaterId(update!.id);
  const restart = async () => {
    if ((await bridge.restartForUpdate?.()) !== "busy") return;
    void toast(intl.formatMessage({ id: "deepcode.lightUpdate.busy" }), { variant: "info" });
    setLaterId(update!.id);
  };

  return (
    <div
      role="status"
      data-testid="remote-notice"
      data-notice-id={notice?.id ?? update?.id}
      className="fixed inset-x-0 top-12 z-40 mx-auto flex w-[min(36rem,calc(100vw-2rem))] items-start gap-3 rounded-lg border border-border bg-surface-raised py-2.5 ps-3.5 pe-2 text-ui-base text-foreground shadow-lg [app-region:no-drag]"
    >
      <Icon
        className={`mt-0.5 size-4 shrink-0 ${warning ? "text-warning" : "text-primary"}`}
        aria-hidden="true"
      />
      <div className="grid min-w-0 flex-1 gap-2">
        <p dir="auto" className="text-start break-words">
          {notice
            ? inLocale(notice.text)
            : inLocale(update!.notes) || intl.formatMessage({ id: "deepcode.lightUpdate.ready" })}
        </p>
        {notice?.linkPath ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => void bridge.openPortal(notice.linkPath!)}
          >
            {intl.formatMessage({ id: "deepcode.notice.open" })}
          </Button>
        ) : null}
        {!notice ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={() => void restart()}>
              {intl.formatMessage({ id: "deepcode.lightUpdate.restart" })}
            </Button>
            <span className="text-ui-sm text-foreground-subtle">
              {intl.formatMessage({ id: "deepcode.lightUpdate.hint" })}
            </span>
          </div>
        ) : null}
      </div>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={intl.formatMessage({ id: "common.close" })}
        onClick={close}
      >
        <XIcon className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
