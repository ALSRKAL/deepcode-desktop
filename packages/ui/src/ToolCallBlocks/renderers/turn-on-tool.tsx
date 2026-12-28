import { useEffect, useRef } from "react";
import { SwitchableToolIcon } from "@/TurnOnToolPermissionBlock.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { readTurnOnToolRequest, turnOnToolNameId } from "@/lib/turnOnTool.js";
import { usePluginManagementStore } from "@/store/pluginManagementStore.js";
import { useZCodeSessionStore } from "@/store/zcodeSessionStore.js";
import { ToolLayout } from "@/ToolCallBlocks/ToolLayout.js";
import type { ToolCallBlockRenderContext } from "@/ToolCallBlocks/shared.js";

export function TurnOnToolCallBlock(context: ToolCallBlockRenderContext) {
  const { intl } = useZCodeIntl();
  const { isRunning, workspacePath } = context;
  const { toolCall } = context.toolCallNode;
  const request = readTurnOnToolRequest(toolCall);
  const turnedOn = !isRunning && toolCall.status === "completed";

  // 开关由 Agent 进程写入；界面里的开关状态和提前建好的新对话都还是旧的，亲眼看到完成时刷新一次。
  // 重新打开历史对话时不会经过“进行中”，不触发。
  const wasRunning = useRef(false);
  useEffect(() => {
    if (isRunning) wasRunning.current = true;
    if (!turnedOn || !wasRunning.current) return;
    wasRunning.current = false;
    useZCodeSessionStore.getState().invalidateDraftRuntime(workspacePath);
    void usePluginManagementStore.getState().refresh(undefined, { background: true });
  }, [isRunning, turnedOn, workspacePath]);

  const messageId = isRunning
    ? "chat.turnOnTool.asking"
    : turnedOn
      ? "chat.turnOnTool.turnedOn"
      : "chat.turnOnTool.notTurnedOn";
  return (
    <ToolLayout
      toolId={toolCall.toolId}
      icon={
        <SwitchableToolIcon
          tool={request?.tool}
          className="size-4 shrink-0 text-foreground-subtle"
        />
      }
      showIcon={context.showIcon !== false}
      canToggle={false}
      kindLabel={intl.formatMessage(
        { id: messageId },
        { tool: request ? intl.formatMessage({ id: turnOnToolNameId(request.tool) }) : "" },
      )}
      primaryText={null}
      isRunning={isRunning}
      title={toolCall.title ?? undefined}
      content={null}
    />
  );
}
