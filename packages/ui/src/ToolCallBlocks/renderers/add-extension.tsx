import { useEffect, useRef } from "react";
import { AddExtensionIcon } from "@/AddExtensionPermissionBlock.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { readAddExtensionRequest } from "@/lib/addExtension.js";
import { useMcpStore } from "@/store/mcpStore.js";
import { useZCodeSessionStore } from "@/store/zcodeSessionStore.js";
import { ToolLayout } from "@/ToolCallBlocks/ToolLayout.js";
import type { ToolCallBlockRenderContext } from "@/ToolCallBlocks/shared.js";

const SAVED_STATUSES = new Set(["ready", "needs_values", "needs_sign_in"]);

export function AddExtensionCallBlock(context: ToolCallBlockRenderContext) {
  const { intl } = useZCodeIntl();
  const { isRunning, workspacePath } = context;
  const { toolCall } = context.toolCallNode;
  const request = readAddExtensionRequest(toolCall);
  // 工具正常结束也可能是“已存在”或“没启动成功”，不能一律说成已添加。
  const output = toolCall.output as { status?: unknown } | undefined;
  const added =
    !isRunning &&
    toolCall.status === "completed" &&
    (typeof output?.status !== "string" || SAVED_STATUSES.has(output.status));

  // 配置由 Agent 进程写入；亲眼看到完成时刷新一次设置里的列表和提前建好的新对话。
  const wasRunning = useRef(false);
  useEffect(() => {
    if (isRunning) wasRunning.current = true;
    if (!added || !wasRunning.current) return;
    wasRunning.current = false;
    useZCodeSessionStore.getState().invalidateDraftRuntime(workspacePath);
    void useMcpStore.getState().loadMcpFromUserDirectory();
  }, [added, isRunning, workspacePath]);

  const messageId = isRunning
    ? "chat.addExtension.asking"
    : added
      ? "chat.addExtension.added"
      : "chat.addExtension.notAdded";
  return (
    <ToolLayout
      toolId={toolCall.toolId}
      icon={
        <AddExtensionIcon kind={request?.kind} className="size-4 shrink-0 text-foreground-subtle" />
      }
      showIcon={context.showIcon !== false}
      canToggle={false}
      kindLabel={intl.formatMessage(
        { id: messageId },
        { name: request ? `\u2068${request.name}\u2069` : "" },
      )}
      primaryText={null}
      isRunning={isRunning}
      title={toolCall.title ?? undefined}
      content={null}
    />
  );
}
