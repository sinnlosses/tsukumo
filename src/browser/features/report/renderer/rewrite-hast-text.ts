// hast の木を歩き、文字ノードだけを置き換える。rehype のプラグインの共通の骨組み。

import type { Element, ElementContent, Root, RootContent } from "hast"

/** `skips` が当たる要素は中を読まずにそのまま残す。`replace` は前にある字から順に呼ぶ。 */
export function rewriteHastText(
  tree: Root,
  skips: (element: Element) => boolean,
  replace: (value: string) => ElementContent[],
): Root {
  const rewriteContent = (node: ElementContent): ElementContent[] => {
    if (node.type === "text") {
      return replace(node.value)
    }
    if (node.type !== "element" || skips(node)) {
      return [node]
    }
    return [{ ...node, children: node.children.flatMap(rewriteContent) }]
  }
  return {
    ...tree,
    children: tree.children.flatMap((child): RootContent[] =>
      child.type === "doctype" ? [child] : rewriteContent(child),
    ),
  }
}
