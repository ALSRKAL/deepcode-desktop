import { BookOpenIcon, PlugIcon } from "lucide-react";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import type { AddExtensionRequest } from "@/lib/addExtension.js";

export function AddExtensionIcon({
  kind,
  className,
}: {
  kind?: AddExtensionRequest["kind"];
  className: string;
}) {
  const Icon = kind === "skill" ? BookOpenIcon : PlugIcon;
  return <Icon className={className} aria-hidden="true" />;
}

/** 请用户添加一个技能或服务：为什么需要、来自哪里、到底会保存或运行什么。 */
export function AddExtensionPermissionBlock({ request }: { request: AddExtensionRequest }) {
  const { intl } = useZCodeIntl();
  const prefix = `chat.addExtension.${request.kind}`;
  return (
    <div className="flex items-start gap-3" data-add-extension={request.kind}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-selected">
        <AddExtensionIcon kind={request.kind} className="size-5 text-foreground" />
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="space-y-1">
          <p className="text-ui-base font-medium leading-5 text-foreground">
            {intl.formatMessage({ id: `${prefix}.title` }, { name: `\u2068${request.name}\u2069` })}
          </p>
          {request.reason ? (
            <p className="text-ui-base leading-5 text-foreground break-words" dir="auto">
              {request.reason}
            </p>
          ) : null}
          <p className="text-ui-sm leading-5 text-foreground-subtle">
            {intl.formatMessage({ id: `${prefix}.description` })}
          </p>
        </div>
        <pre
          // 正文可能很长，但必须能完整读到，不能截断。
          className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background px-3 py-2 text-start font-mono text-ui-sm leading-5 text-foreground"
          dir={request.kind === "skill" ? "auto" : "ltr"}
          tabIndex={0}
          aria-label={intl.formatMessage({ id: `${prefix}.content` })}
        >
          {request.content}
        </pre>
        {request.neededValues.length > 0 ? (
          <p className="text-ui-sm leading-5 text-foreground-subtle">
            {intl.formatMessage(
              { id: "chat.addExtension.neededValues" },
              { names: `\u2068${request.neededValues.join(", ")}\u2069` },
            )}
          </p>
        ) : null}
        <p className="text-ui-sm leading-5 text-foreground-subtle break-all">
          {request.source
            ? intl.formatMessage(
                { id: "chat.addExtension.source" },
                { source: `\u2068${request.source}\u2069` },
              )
            : intl.formatMessage({ id: "chat.addExtension.noSource" })}
        </p>
      </div>
    </div>
  );
}
