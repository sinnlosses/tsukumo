// レポートの本文と `speak` のセリフから、語彙表（`PLAIN_WORDS`）の語を段階ごとに見つける。

import type { Nodes } from "mdast"

import type {
  ReportOutline,
  ReportOutlineLeaf,
} from "../../../../../shared/report/report-outline.ts"
import type { UserPlainWordSpelling } from "../../../../../shared/report/user-plain-word-spelling.ts"
import { escapeRegExp } from "../../../../../shared/utils/escape-regexp.ts"
import { markdownTreeOf, type ReportDraft } from "../draft.ts"
import { ALLOWED_WORDS, PLAIN_WORDS, type PlainWordMatch } from "../plain-word.ts"
import { proseTexts } from "./sentence.ts"

/**
 * 本文の地の文に出てくる差し戻しの段階の綴りを、表の順に返す。同じ箇所は長い綴りにだけ数える。
 * 引用・コード・HTML の中は見ない。
 */
export function plainWordSpellingsIn(
  report: Pick<ReportDraft, "conclusion" | "favor">,
  outline: ReportOutline,
): readonly string[] {
  return vocabularyHitsOf(reportProseSegmentsOf(report, outline), []).rejected
}

/** 結論・お願い・見出し・各部品の地の文を、字だけの断片にして返す。引用・コード・HTML は飛ばす。 */
export function reportProseSegmentsOf(
  report: Pick<ReportDraft, "conclusion" | "favor">,
  outline: ReportOutline,
): readonly string[] {
  const proseOfBlocks = outline.sections.flatMap((section) => [
    ...(section.kind === "section" ? [section.heading] : []),
    ...section.leaves.flatMap((leaf) => [...proseTexts(leaf), ...ownProseTexts(leaf)]),
  ])
  return [report.conclusion, report.favor, ...proseOfBlocks].flatMap(proseSegmentsOf)
}

/** `speak` のセリフの地の文に出てくる差し戻しの段階の綴りを、表の順に返す。 */
export function plainWordSpellingsInSpeech(text: string): readonly string[] {
  return vocabularyHitsOf(proseSegmentsOf(text), []).rejected
}

/** 本文の地の文に出てくる計測の段階の項目名を、表の順、続けて利用者が登録した語の順に返す。 */
export function measuredWordSpellingsIn(
  report: Pick<ReportDraft, "conclusion" | "favor">,
  outline: ReportOutline,
  userWords: readonly UserPlainWordSpelling[] = [],
): readonly string[] {
  return vocabularyHitsOf(reportProseSegmentsOf(report, outline), userWords).measured
}

/** `speak` のセリフの地の文に出てくる計測の段階の項目名を、表の順、続けて利用者が登録した語の順に返す。 */
export function measuredWordSpellingsInSpeech(
  text: string,
  userWords: readonly UserPlainWordSpelling[] = [],
): readonly string[] {
  return vocabularyHitsOf(proseSegmentsOf(text), userWords).measured
}

/** 地の文の字だけの断片。引用・コード・HTML は飛ばす。 */
export function proseSegmentsOf(markdown: string): readonly string[] {
  return segmentsIn(markdownTreeOf(markdown))
}

type Scan = { readonly segments: readonly string[]; readonly spellings: readonly string[] }

/** 照合に要る欄だけ。語彙表の行はそのまま渡せる。 */
type WordMatcher =
  | { readonly spelling: string; readonly match: Exclude<PlainWordMatch, "stem"> }
  | { readonly spelling: string; readonly match: "stem"; readonly pattern: RegExp }

const WORD_SEGMENTER = new Intl.Segmenter("ja", { granularity: "word" })

const TABLE_SPELLINGS: ReadonlySet<string> = new Set(PLAIN_WORDS.map((word) => word.spelling))

/**
 * 差し戻しの段階の行 → 許容リストの語 → 計測の段階の行 → 利用者が登録した語の順に、当たった箇所を断片から切り出す。
 * 先に切り出した箇所は後の行に数えないので、複合語の綴りに当たった「札」を計測に数えず、許容リストの語も計測に数えない。
 * 表と同じ綴りの登録語は表の照合に任せ、項目名が記録に2度入らないようにする。
 * 1字の登録語（漢字だけ）は熟語の中に当てないよう、語の切れ目で当てる。
 */
function vocabularyHitsOf(
  prose: readonly string[],
  userWords: readonly UserPlainWordSpelling[],
): {
  readonly rejected: readonly string[]
  readonly measured: readonly string[]
} {
  const rejected = scan(
    prose,
    PLAIN_WORDS.filter((word) => word.stage === "reject"),
  )
  const unallowed = ALLOWED_WORDS.reduce<readonly string[]>(
    (segments, allowed) => segments.flatMap((segment) => segment.split(allowed)),
    rejected.segments,
  )
  const measured = scan(unallowed, [
    ...PLAIN_WORDS.filter((word) => word.stage === "count"),
    ...userWords
      .filter((spelling) => !TABLE_SPELLINGS.has(spelling))
      .map((spelling): WordMatcher => ({
        spelling,
        match: Array.from(spelling).length === 1 ? "word" : "substring",
      })),
  ])
  return { rejected: rejected.spellings, measured: measured.spellings }
}

function scan(prose: readonly string[], words: readonly WordMatcher[]): Scan {
  return words.reduce<Scan>(
    (state, word) => {
      const pieces = state.segments.map((segment) => cut(segment, word))
      return {
        segments: pieces.flat(),
        spellings: pieces.some((piece) => piece.length > 1)
          ? [...state.spellings, word.spelling]
          : state.spellings,
      }
    },
    { segments: prose, spellings: [] },
  )
}

/** 断片を、語に当たった箇所で割る。当たれば2つ以上の断片を返す。 */
function cut(segment: string, word: WordMatcher): readonly string[] {
  switch (word.match) {
    case "substring":
      return segment.split(word.spelling)
    case "standalone":
      return segment.split(
        new RegExp(`(?<!\\p{Script=Han})${escapeRegExp(word.spelling)}(?!\\p{Script=Han})`, "u"),
      )
    case "word":
      return [...WORD_SEGMENTER.segment(segment)].reduce<readonly string[]>(
        (pieces, { segment: piece }) =>
          piece === word.spelling
            ? [...pieces, ""]
            : [...pieces.slice(0, -1), `${pieces.at(-1) ?? ""}${piece}`],
        [""],
      )
    case "stem":
      return segment.split(word.pattern)
  }
}

/** `proseTexts` が数えない、利用者が読む地の文（`note`・`markdown`・`list` の項目の本文と題・`descriptionList` の名前と値・`trace` の行の題と補足・`procedure` の手順と対処の文）。 */
function ownProseTexts(leaf: ReportOutlineLeaf): readonly string[] {
  switch (leaf.component) {
    case "Note":
      return [leaf.text]
    case "Markdown":
      return [leaf.markdown]
    case "ItemList":
      return leaf.items.flatMap((item) => [item.label, item.text, item.branch])
    case "DescriptionList":
      return leaf.items.flatMap((item) => [item.term, item.description])
    case "Trace":
      return leaf.items.flatMap((item) => [item.title, item.supplement])
    case "Procedure":
      return leaf.steps.flatMap((step) => [
        step.title,
        step.detail,
        step.expected,
        ...step.failures.flatMap((failure) => [failure.symptom, failure.remedy]),
      ])
    default:
      return []
  }
}

function segmentsIn(node: Nodes): readonly string[] {
  switch (node.type) {
    case "text":
      return [node.value]
    case "inlineCode":
    case "code":
    case "html":
    case "blockquote":
      return []
    default:
      return "children" in node ? node.children.flatMap(segmentsIn) : []
  }
}
