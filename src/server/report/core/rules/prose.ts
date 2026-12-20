// 文章の検査の家族。違反の型・検出・差し戻し文を持つ。

import { sumBy, unique } from "remeda"

import {
  MAX_FIRST_SENTENCE,
  MAX_HEADING,
  MAX_SLIDE_HEADING,
  MAX_SLIDE_TEXT,
} from "../../../../shared/report/report-limit.ts"
import { type ReportOutline, sectionLeaves } from "../../../../shared/report/report-outline.ts"
import type { ReportBodyForm } from "../../../../shared/session/session-default.ts"
import type { ReportDraft } from "./draft.ts"
import { PLAIN_WORDS } from "./plain-word.ts"
import { reportFieldNamesInSpeech } from "./prose/field-name-find.ts"
import { foreignKanjiIn, foreignKanjiInSpeech } from "./prose/foreign-kanji-find.ts"
import { brokenInlineMarks } from "./prose/inline-mark.ts"
import { plainWordSpellingsIn } from "./prose/plain-word-find.ts"
import {
  hasArrow,
  isBadHeading,
  isLabeledOrdered,
  isNonJapanese,
  labelInItemCount,
  proseTexts,
} from "./prose/sentence.ts"
import { slideProseCounts } from "./prose/slide.ts"

export type ProseViolation =
  /** セクションが2つ以上あるのに見出しの無いセクションがある。`count` は見出しの無いセクションの数。 */
  | { readonly kind: "untitled-section"; readonly count: number }
  /**
   * `conclusion` の1要素目が全角50字を超える。`count` は1か0、`length` は1要素目の字数。
   * `reportBodyForm` は差し戻し文の補足の移し先を選ぶ。
   */
  | {
      readonly kind: "long-first-sentence"
      readonly count: number
      readonly length: number
      readonly reportBodyForm: ReportBodyForm
    }
  /** 節の `heading` が30字を超える、または疑問文（末尾が `?`・`？`）。`count` は該当の節の数。スライドで組んだ本文では数えない。 */
  | { readonly kind: "bad-heading"; readonly count: number }
  /** スライドの `heading` が空・40字を超える・疑問文。`count` は該当のスライドの数。 */
  | { readonly kind: "bad-slide-heading"; readonly count: number }
  /** スライドの `text` の `Paragraph` が見える字数で120字を超える。`count` は該当のスライドの数。 */
  | { readonly kind: "long-slide-text"; readonly count: number }
  /** `text` の塊か表のセルに ` → ` がある（インラインコードの中は除く）。`count` は該当の塊の数。 */
  | { readonly kind: "arrow-in-prose"; readonly count: number }
  /** `flow` でない `list` で、`label` の無い項目の `text` が「名前: 説明」で始まる。`count` は該当の項目の数。 */
  | { readonly kind: "label-in-item"; readonly count: number }
  /** 項目が3つ以上の `ordered` の `list` で、全部の項目に `label` がある。`count` は該当の塊の数。 */
  | { readonly kind: "labeled-ordered"; readonly count: number }
  /** `text` の塊が、仮名も漢字も無く英語の語が並ぶ地の文になっている。`count` は該当の数。 */
  | { readonly kind: "non-japanese"; readonly count: number }
  /** 地の文に、言い換え表（`PLAIN_WORDS`）の語がある。`spellings` は見つけた表の綴りで、書いた文面は持たない。 */
  | {
      readonly kind: "plain-word"
      readonly count: number
      readonly spellings: readonly string[]
    }
  /**
   * 結論・`text` の塊・`list` の項目・`table` のセルに、行内の印の書式に当たらない `{{` がある。
   * `count` はその `{{` の数で、本文の字は持たない。
   */
  | { readonly kind: "broken-inline-mark"; readonly count: number }
  /** 締めのセリフか待ちの一言に、`report` の欄の名前がある。`names` は見つけた欄の名前で、書いた文面は持たない。 */
  | {
      readonly kind: "field-name-in-speech"
      readonly count: number
      readonly names: readonly string[]
    }
  /** 地の文かセリフに Shift_JIS に無い漢字がある。`chars` は当たった字で、書いた文面は持たない。 */
  | {
      readonly kind: "foreign-kanji"
      readonly count: number
      readonly chars: readonly string[]
    }

/** 文章の違反を、当てはまらないもの（`count` が 0）も含めて並べる。 */
export function detectProseViolations(
  report: ReportDraft,
  outline: ReportOutline,
): readonly ProseViolation[] {
  const leaves = sectionLeaves(outline)
  const firstSentenceLength = report.conclusionSentenceChars[0] ?? 0
  const plainWords = plainWordSpellingsIn(report, outline)
  const fieldNames = unique((report.speechTexts ?? []).flatMap(reportFieldNamesInSpeech))
  const foreignKanji = unique([
    ...foreignKanjiIn(report, outline),
    ...(report.speechTexts ?? []).flatMap(foreignKanjiInSpeech),
  ])
  const sections = report.reportBodyForm === "sections"
  const slideCounts = sections
    ? { badHeading: 0, longText: 0 }
    : slideProseCounts(report.components)

  return [
    {
      kind: "untitled-section",
      count:
        !sections || outline.sections.length < 2
          ? 0
          : outline.sections.filter(
              (section) => section.kind === "loose" || section.heading.trim() === "",
            ).length,
    },
    {
      kind: "long-first-sentence",
      count: firstSentenceLength > MAX_FIRST_SENTENCE ? 1 : 0,
      length: firstSentenceLength,
      reportBodyForm: report.reportBodyForm,
    },
    {
      kind: "bad-heading",
      count: sections
        ? outline.sections.filter(
            (section) => section.kind === "section" && isBadHeading(section.heading),
          ).length
        : 0,
    },
    { kind: "bad-slide-heading", count: slideCounts.badHeading },
    { kind: "long-slide-text", count: slideCounts.longText },
    {
      kind: "arrow-in-prose",
      count: leaves.filter((leaf) => proseTexts(leaf).some(hasArrow)).length,
    },
    {
      kind: "label-in-item",
      count: sumBy(leaves, labelInItemCount),
    },
    {
      kind: "labeled-ordered",
      count: leaves.filter((leaf) => isLabeledOrdered(leaf)).length,
    },
    {
      kind: "non-japanese",
      count: leaves.filter((leaf) => leaf.component === "Paragraph" && isNonJapanese(leaf.text))
        .length,
    },
    { kind: "plain-word", count: plainWords.length, spellings: plainWords },
    { kind: "broken-inline-mark", count: brokenInlineMarks(report, outline) },
    { kind: "field-name-in-speech", count: fieldNames.length, names: fieldNames },
    { kind: "foreign-kanji", count: foreignKanji.length, chars: foreignKanji },
  ]
}

const PROSE_KINDS: ReadonlySet<string> = new Set<ProseViolation["kind"]>([
  "untitled-section",
  "long-first-sentence",
  "bad-heading",
  "bad-slide-heading",
  "long-slide-text",
  "arrow-in-prose",
  "label-in-item",
  "labeled-ordered",
  "non-japanese",
  "plain-word",
  "broken-inline-mark",
  "field-name-in-speech",
  "foreign-kanji",
])

export function isProseViolation(violation: {
  readonly kind: string
}): violation is ProseViolation {
  return PROSE_KINDS.has(violation.kind)
}

/** 文章の違反を、差し戻すときの1行の文面にする。 */
export function proseViolationMessage(violation: ProseViolation): string {
  switch (violation.kind) {
    case "untitled-section":
      return `見出しの無いセクションが${violation.count}個ある。セクションが2つ以上なら全部に \`heading\` を付ける`
    case "long-first-sentence":
      return `\`conclusion\` の1要素目がいま${String(violation.length)}字で、全角${String(MAX_FIRST_SENTENCE)}字を超える。1要素目を短くし、補足は${FIRST_SENTENCE_OVERFLOW_PLACES[violation.reportBodyForm]}へ移す`
    case "bad-heading":
      return `見出しが${violation.count}個、${String(MAX_HEADING)}字を超えるか疑問文になっている。そのセクションの結論を言う短い語にする`
    case "bad-slide-heading":
      return `見出しが空か、${String(MAX_SLIDE_HEADING)}字を超えるか、疑問文のスライドが${violation.count}枚ある。\`heading\` はそのスライドの結論を言う${String(MAX_SLIDE_HEADING)}字以内の1文にする`
    case "long-slide-text":
      return `\`text\` の \`Paragraph\` が${String(MAX_SLIDE_TEXT)}字（インラインコードの中身も数える）を超えるスライドが${violation.count}枚ある。本文は${String(MAX_SLIDE_TEXT)}字以内に縮め、収まらない根拠は \`details\` へ移す`
    case "arrow-in-prose":
      return `地の文・表のセルに \`A → B\` と書いた部品が${violation.count}個ある。セルは \`from\` / \`to\`、流れは \`ItemList\` の \`flow\` にする`
    case "label-in-item":
      return `\`ItemList\` の項目の \`text\` が「名前: 説明」の形になっているものが${violation.count}個ある。名前を \`label\` に分離する（名前と値だけの並びは \`DescriptionList\`）`
    case "labeled-ordered":
      return `全部の項目に \`label\` がある3段以上の \`ordered\` の \`ItemList\` が${violation.count}個ある。名前の付いたフェーズを辿る流れは \`flow\` にする`
    case "non-japanese":
      return `仮名も漢字も無い英語の地の文が${violation.count}個ある。日本語で書き直す（識別子・パス・コマンド・コードは \`\` で囲めば英語のままでよい）`
    case "plain-word":
      return `地の文にわかりにくい語がある。${plainWordReplacements(violation.spellings)}。言い換えて書き直す（コード・引用の中は対象外）`
    case "broken-inline-mark":
      return `行内の印の書式（\`{{A → B}}\`・\`{{spark: 数 数 …}}\`・\`{{a / b}}\`）に当たらない \`{{\` が${violation.count}個ある。書式に合わせて直すか、\`{{\` を使用しない書き方にする`
    case "field-name-in-speech":
      return `\`closing\`・\`waitingLine\` のセリフに${fieldNameAdvice(violation.names)}`
    case "foreign-kanji":
      return `地の文かセリフに${foreignKanjiAdvice(violation.chars)}`
  }
}

/** 結論の1要素目に収まらない補足の移し先。`slides` の合併には `Section` が無い。 */
const FIRST_SENTENCE_OVERFLOW_PLACES = {
  sections: "2要素目か `Section` ",
  slides: "2要素目かスライドの本文",
} as const satisfies Record<ReportBodyForm, string>

/** `speak` のセリフに日本語でない漢字があるときの戻り値。当たった字だけで、セリフの文面は写さない。 */
export function speechForeignKanjiRejectionText(chars: readonly string[]): string {
  return `セリフに${foreignKanjiAdvice(chars)}。このセリフは画面に出していないので、書き直して呼び直す`
}

/** `speak` のセリフに欄の名前があるときの戻り値。見つけた欄の名前だけで、セリフの文面は写さない。 */
export function speechFieldNameRejectionText(names: readonly string[]): string {
  return `セリフに${fieldNameAdvice(names)}。このセリフは画面に出していないので、書き直して呼び直す`
}

/** `speak` のセリフの地の文に表の語があるときの戻り値。表から取った語だけで、セリフの文面は写さない。 */
export function speechPlainWordRejectionText(spellings: readonly string[]): string {
  return `地の文にわかりにくい語がある。${plainWordReplacements(spellings)}。このセリフは画面に出していないので、言い換えて書き直して呼び直す（コード・引用の中は対象外）`
}

/** 見つけた綴りごとに「綴り → 言い換え先」を並べる。表から取った語だけで、書かれた文面は写さない。 */
function plainWordReplacements(spellings: readonly string[]): string {
  return spellings
    .map((spelling) => {
      const word = PLAIN_WORDS.find((entry) => entry.spelling === spelling)
      return word === undefined ? spelling : `「${spelling}」は「${word.replacement}」`
    })
    .join("・")
}

function foreignKanjiAdvice(chars: readonly string[]): string {
  return `日本語でない漢字（${chars.map((char) => `「${char}」`).join("・")}）がある。日本語の漢字（通用の字体）で書き直す。人名・引用の原文の字はバッククォートで囲む（コード・Markdown の引用の中は対象外。「」の中は対象）`
}

function fieldNameAdvice(names: readonly string[]): string {
  return `欄の名前（${names.map((name) => `\`${name}\``).join("・")}）がある。欄の名前は画面に出ないので、画面に見える語（結論の下の数のカード・したこと・お願い・セクションの見出しなど）で指して書き直す`
}
