import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockWrapButton,
} from "@/components/ai-elements/code-block.js";

// Radix 会在浏览器工具及执行详情打开时立即测量高度；代码块默认的 200px 离屏占位
// 会让动画先展开过头再回落。两层内容都只在对应区域展开时挂载，使用真实布局不会损失长会话性能。
const COLLAPSIBLE_CODE_LAYOUT_STYLE = {
  containIntrinsicSize: "none",
  contentVisibility: "visible",
} as const;

export function FriendlyCodeBlock({
  cardSurface = false,
  code,
  copyLabel,
  eagerLayout = false,
  label,
  language,
  wrapLabel,
}: {
  cardSurface?: boolean;
  code: string;
  copyLabel: string;
  eagerLayout?: boolean;
  label: string;
  language: string;
  wrapLabel: string;
}) {
  return (
    <CodeBlock
      className={cardSurface ? "bg-card" : undefined}
      code={code}
      enableSyntaxHighlighting={language !== "log"}
      language={language}
      renderMermaid={false}
      style={eagerLayout ? COLLAPSIBLE_CODE_LAYOUT_STYLE : undefined}
      wrapLongLines
    >
      <CodeBlockHeader className="ps-3 pe-2 pt-2">
        <CodeBlockTitle>
          <span className="text-ui-base font-medium text-foreground-subtle">{label}</span>
        </CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockWrapButton aria-label={wrapLabel} title={wrapLabel} />
          <CodeBlockCopyButton aria-label={copyLabel} title={copyLabel} />
        </CodeBlockActions>
      </CodeBlockHeader>
    </CodeBlock>
  );
}
