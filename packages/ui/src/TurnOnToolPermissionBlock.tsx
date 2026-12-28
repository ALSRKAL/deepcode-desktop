import {
  AppWindowIcon,
  ChartColumnIcon,
  FileTextIcon,
  GlobeIcon,
  MonitorIcon,
  PresentationIcon,
  SmartphoneIcon,
  TableIcon,
  type LucideIcon,
} from "lucide-react";
import type { SwitchableToolId } from "@zcode/shared";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { turnOnToolNameId, type TurnOnToolRequest } from "@/lib/turnOnTool.js";

const TOOL_ICONS: Record<SwitchableToolId, LucideIcon> = {
  "browser-use": GlobeIcon,
  "computer-use": MonitorIcon,
  pdf: FileTextIcon,
  documents: FileTextIcon,
  spreadsheets: TableIcon,
  presentations: PresentationIcon,
  visualize: ChartColumnIcon,
  "android-emulator": SmartphoneIcon,
  "ios-simulator": SmartphoneIcon,
};

export function SwitchableToolIcon({
  tool,
  className,
}: {
  tool?: SwitchableToolId;
  className: string;
}) {
  const Icon = tool ? TOOL_ICONS[tool] : AppWindowIcon;
  return <Icon className={className} aria-hidden="true" />;
}

/** 请用户打开一个被关闭的工具：是什么、能做什么、这次为什么需要。 */
export function TurnOnToolPermissionBlock({ request }: { request: TurnOnToolRequest }) {
  const { intl } = useZCodeIntl();
  return (
    <div className="flex items-start gap-3" data-turn-on-tool={request.tool}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-selected">
        <SwitchableToolIcon tool={request.tool} className="size-5 text-foreground" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-ui-base font-medium leading-5 text-foreground">
          {intl.formatMessage(
            { id: "chat.turnOnTool.title" },
            { tool: intl.formatMessage({ id: turnOnToolNameId(request.tool) }) },
          )}
        </p>
        {request.reason ? (
          <p className="text-ui-base leading-5 text-foreground break-words" dir="auto">
            {request.reason}
          </p>
        ) : null}
        <p className="text-ui-sm leading-5 text-foreground-subtle">
          {intl.formatMessage({ id: `chat.turnOnTool.${request.tool}.description` })}
        </p>
      </div>
    </div>
  );
}
