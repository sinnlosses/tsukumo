// 上流の文面（モデルに渡す文面と作業役が読む文書）の地の文から、差し戻しの段階の語と和語の動詞を1件ずつ拾う。
// 地の文の読み方と語彙表は実行時の語彙の検査のものを使い、ここに語の一覧を持たない。

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { countBy, entries } from "remeda"

import {
  type AstNode,
  arrayField,
  objectField,
  parseProgram,
  stringField,
} from "../../scripts/dev/lib/ast-node.ts"
import { PLAIN_WORDS } from "../../src/server/report/core/rules/plain-word.ts"
import {
  plainWordSpellingsInSpeech,
  proseSegmentsOf,
} from "../../src/server/report/core/rules/prose/plain-word-find.ts"
import { astAllChildren } from "../architecture/ast-node.ts"

export type VocabularyCategory = "rejected" | "wagoVerb"

export type VocabularyHit = {
  readonly category: VocabularyCategory
  readonly spelling: string
}

export const SUBMODULE_PREFIX = "vendor/tsukumo-plugins/"

const CATEGORY_LABELS = {
  rejected: "差し戻しの段階の語",
  wagoVerb: "和語の動詞",
} as const satisfies Record<VocabularyCategory, string>

const WAGO_VERBS = PLAIN_WORDS.flatMap((word) =>
  word.kind === "wago-verb" && word.match === "stem" ? [word] : [],
)

const SENTENCE_BREAK = /[。\n]/u

/**
 * 差し戻しの段階の語は、文ごとに綴りを1件と数える（同じ文の中の同じ綴りの2回目は数えない）。
 * 和語の動詞は、語幹に当たった箇所を1件ずつ数える。
 * インラインコード・コードブロック・HTML・引用の中は数えない。
 */
export function vocabularyHitsIn(markdown: string): readonly VocabularyHit[] {
  const segments = proseSegmentsOf(markdown)
  const rejected = segments
    .flatMap((segment) => segment.split(SENTENCE_BREAK))
    .flatMap((sentence) => plainWordSpellingsInSpeech(sentence))
    .map((spelling): VocabularyHit => ({ category: "rejected", spelling }))
  const wagoVerbs = segments.flatMap((segment) =>
    WAGO_VERBS.flatMap((word) =>
      [...segment.matchAll(word.pattern)].map((): VocabularyHit => ({
        category: "wagoVerb",
        spelling: word.spelling,
      })),
    ),
  )
  return [...rejected, ...wagoVerbs]
}

/**
 * TypeScript の本文の文字列を、断片ごとに返す。
 * テンプレートリテラルは地の部分を、`+` の連なりは文字列の項を、それぞれ "" でつないで1断片にする。
 * 埋め込みの式と、連なりの文字列でない項の中は、別の断片として拾う。コメントは拾わない。
 */
export function stringLiteralTextsOf(source: string): readonly string[] {
  const program = parseProgram("source.ts", source)
  if (program === undefined) {
    throw new Error("TypeScript の本文として読めない")
  }
  return textsIn(program).filter((text) => text !== "")
}

/** `relPath` は `root` からの相対で、文面にもそのまま出る。 */
export function vocabularyOverLimitMessages(
  root: string,
  relPath: string,
  limit: Readonly<Record<VocabularyCategory, number>>,
): readonly string[] {
  const hits = vocabularyHitsOfFile(root, relPath)
  const origin = relPath.startsWith(SUBMODULE_PREFIX)
    ? "。submodule（vendor/tsukumo-plugins）の版で、tsukumo の側では書き換えられない"
    : ""
  return entries(CATEGORY_LABELS).flatMap(([category, label]) => {
    const found = hits.filter((hit) => hit.category === category)
    if (found.length <= limit[category]) {
      return []
    }
    const bySpelling = entries(countBy(found, (hit) => hit.spelling))
      .map(([spelling, count]) => `${spelling}×${count}`)
      .join(" ")
    return [
      `${relPath}: ${label}が ${found.length}件（${bySpelling}）で、上限 ${limit[category]}件を超えた${origin}`,
    ]
  })
}

/** `.md` は全文を、それ以外は `stringLiteralTextsOf` の断片を、断片どうしを連結せずに数える。 */
function vocabularyHitsOfFile(root: string, relPath: string): readonly VocabularyHit[] {
  const content = readFileSync(join(root, relPath), "utf8")
  const texts = relPath.endsWith(".md") ? [content] : stringLiteralTextsOf(content)
  return texts.flatMap(vocabularyHitsIn)
}

type PlusChain = { readonly text: string; readonly others: readonly AstNode[] }

function textsIn(node: AstNode): readonly string[] {
  switch (stringField(node, "type")) {
    case "Literal":
      return [stringField(node, "value") ?? ""]
    case "TemplateLiteral":
      return [templateText(node), ...arrayField(node, "expressions").flatMap(textsIn)]
    case "BinaryExpression": {
      if (stringField(node, "operator") !== "+") {
        return astAllChildren(node).flatMap(textsIn)
      }
      const chain = plusChainOf(node)
      return [chain.text, ...chain.others.flatMap(textsIn)]
    }
    default:
      return astAllChildren(node).flatMap(textsIn)
  }
}

function plusChainOf(node?: AstNode): PlusChain {
  if (node === undefined) {
    return { text: "", others: [] }
  }
  const type = stringField(node, "type")
  if (type === "BinaryExpression" && stringField(node, "operator") === "+") {
    const left = plusChainOf(objectField(node, "left"))
    const right = plusChainOf(objectField(node, "right"))
    return { text: left.text + right.text, others: [...left.others, ...right.others] }
  }
  const literal = type === "Literal" ? stringField(node, "value") : undefined
  if (literal !== undefined) {
    return { text: literal, others: [] }
  }
  if (type === "TemplateLiteral") {
    return { text: templateText(node), others: arrayField(node, "expressions") }
  }
  return { text: "", others: [node] }
}

function templateText(node: AstNode): string {
  return arrayField(node, "quasis")
    .map((quasi) => stringField(objectField(quasi, "value"), "cooked") ?? "")
    .join("")
}
