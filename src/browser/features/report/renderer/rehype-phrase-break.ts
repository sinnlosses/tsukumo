// 本文の字の文節の境目に `wbr` を置き、数と単位を折らない `span` で包む rehype のプラグイン。
// 字は足しも引きもせず、`code`・`pre` の中は触らない。

import type { ElementContent, Root, RootContent } from "hast"

import { phrasePiecesOf, type PhrasePiece } from "../../../domain/report/phrase.ts"
import styles from "./report-notation.module.css"

const SKIPPED_TAG_NAMES: ReadonlySet<string> = new Set(["code", "pre", "svg"])

export function rehypePhraseBreak(): (tree: Root) => Root {
  const rewriteContent = (node: ElementContent): ElementContent[] => {
    if (node.type === "text") {
      return phrasePiecesOf(node.value).map(pieceNode)
    }
    if (node.type !== "element" || SKIPPED_TAG_NAMES.has(node.tagName)) {
      return [node]
    }
    return [{ ...node, children: node.children.flatMap(rewriteContent) }]
  }
  return (tree) => ({
    ...tree,
    children: tree.children.flatMap((child): RootContent[] =>
      child.type === "doctype" ? [child] : rewriteContent(child),
    ),
  })
}

function pieceNode(piece: PhrasePiece): ElementContent {
  switch (piece.kind) {
    case "break":
      return { type: "element", tagName: "wbr", properties: {}, children: [] }
    case "keep":
      return {
        type: "element",
        tagName: "span",
        properties: { className: [styles["report-keep"]] },
        children: [{ type: "text", value: piece.value }],
      }
    case "text":
      return { type: "text", value: piece.value }
  }
}
