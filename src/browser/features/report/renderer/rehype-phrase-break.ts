// 本文の字の文節の境目に `wbr` を置き、数と単位を折らない `span` で包む rehype のプラグイン。
// 字は足しも引きもせず、`code`・`pre` の中は触らない。

import type { ElementContent, Root } from "hast"

import { phrasePiecesOf, type PhrasePiece } from "../../../domain/report/phrase.ts"
import styles from "./report-notation.module.css"
import { rewriteHastText } from "./rewrite-hast-text.ts"

const SKIPPED_TAG_NAMES: ReadonlySet<string> = new Set(["code", "pre", "svg"])

export function rehypePhraseBreak(): (tree: Root) => Root {
  return (tree) =>
    rewriteHastText(
      tree,
      (element) => SKIPPED_TAG_NAMES.has(element.tagName),
      (value) => phrasePiecesOf(value).map(pieceNode),
    )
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
