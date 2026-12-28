import {
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  type LexicalEditor,
  type RangeSelection,
} from "lexical";

function textBeforeCaret(selection: RangeSelection): string {
  const start = selection.isBackward() ? selection.focus : selection.anchor;
  const node = start.getNode();
  if ($isTextNode(node)) {
    const own = node.getTextContent().slice(0, start.offset);
    return own || (node.getPreviousSibling()?.getTextContent() ?? "");
  }
  return $isElementNode(node)
    ? (node.getChildAtIndex(start.offset - 1)?.getTextContent() ?? "")
    : "";
}

/** 把听写文字放在光标处（有选区则替换）；前面紧挨着文字时补一个空格。 */
export function insertDictatedText(editor: LexicalEditor, text: string): void {
  editor.update(() => {
    const root = $getRoot();
    if (root.isEmpty()) root.append($createParagraphNode());
    const current = $getSelection();
    const selection = $isRangeSelection(current) ? current : root.selectEnd();
    const separator = /\S$/u.test(textBeforeCaret(selection)) ? " " : "";
    selection.insertRawText(`${separator}${text}`);
  });
  editor.focus();
}
