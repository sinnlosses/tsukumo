// `report` の塊の使われ方（`~/.tsukumo/report-usage/<YYYY-MM-DD>.jsonl`）を集計し、
// 「塊の種類 × レポート数」「塊の欄 × レポート数」「modified のファイルがあるのに前後図も画像も無いレポート」
// 「段1の図を含むレポート」「画像を読んだのに image が無いレポート」「`figure` の種類 × レポート数」「`none` の理由 × レポート数」
// 「報告の種類 × レポート数」「種類ごとに必須の塊が無い割合」「報告のパターン × レポート数」「報告のパターン × 報告の種類」
// 「逃げ道の中の記法 × レポート数」「差し戻しの種類 × 回数」「セリフの語彙の差し戻し × 回数」を割合つきで出す。
// 読むのは `MIN_FORMAT_VERSION` 以降の行だけで、それより古い行は捨てる。
// `keyFigures` の有無と、結論に数が並ぶのに無い割合も、その欄を記録した行が分母。
// 疑似セッションの行（`driver` が `fake`、無い行は `sessionId` が `fake-session`）は、既定で全部の表から除く。
//
// 使い方:
//   node scripts/runtime/report-block-usage.ts                       # 直近28日
//   node scripts/runtime/report-block-usage.ts --days 14             # 直近14日
//   node scripts/runtime/report-block-usage.ts --include-fake        # 疑似セッションの行も数える

import process from "node:process"

import { keys, omit } from "remeda"

import { reportUsageDir } from "../../src/server/report/adapter/report-usage-log.ts"
import { A2UI_STRUCTURE_REJECTION_REASONS } from "../../src/server/report/core/review/report-review.ts"
import { REPORT_PROCEDURE_REJECTIONS } from "../../src/server/report/core/rules/procedure-rejection.ts"
import {
  ESCAPE_NOTATIONS,
  MARKDOWN_NOTATIONS,
} from "../../src/server/report/core/rules/prose/notation.ts"
import { REPORT_REJECTION_MODES } from "../../src/server/report/core/rules/rejection-mode.ts"
import { LEAF_COMPONENT_FIELDS } from "../../src/server/report/core/usage/report-usage.ts"
import { LEAF_COMPONENT_KIND_LIST } from "../../src/shared/report/a2ui-report-catalog.ts"
import { parseDaysOption } from "../shared/days-option.ts"
import { argumentCharsSection } from "./argument-chars-section.ts"
import { table } from "./count-table.ts"
import { countedSection } from "./counted-section.ts"
import { countSection } from "./diagram-count-section.ts"
import { figureFieldSection } from "./figure-field-section.ts"
import { genreSection } from "./genre-section.ts"
import { patternSection } from "./pattern-section.ts"
import { readRecentRecords } from "./read-recent-usage.ts"
import { rejectionResolutionSection } from "./rejection-resolution-section.ts"
import { keyFiguresRowOf, PAST_BLOCK_FIELDS, PAST_BLOCK_KINDS } from "./report-usage-row.ts"
import {
  figureSection,
  howToVerifySection,
  imageOversightSection,
  keyFiguresSection,
  modifiedWithoutVisualSection,
  shortTableSection,
} from "./report-usage-section.ts"
import { sectionBlockSection } from "./section-block-section.ts"
import { shapeTagSection } from "./shape-tag-section.ts"
import { toolErrorFieldSection } from "./tool-error-field-section.ts"
import {
  speechCountSection,
  speechRejectionSection,
  vocabularySection,
} from "./vocabulary-section.ts"

const USAGE = `使い方:
  node scripts/runtime/report-block-usage.ts             # 直近28日
  node scripts/runtime/report-block-usage.ts --days <日数>
  node scripts/runtime/report-block-usage.ts --include-fake  # 疑似セッションの行も数える`

const INCLUDE_FAKE_FLAG = "--include-fake"

const DEFAULT_DAYS = 28

const argv = process.argv.slice(2)
const includeFake = argv.includes(INCLUDE_FAKE_FLAG)
const days = parseDaysOption(
  argv.filter((argument) => argument !== INCLUDE_FAKE_FLAG),
  DEFAULT_DAYS,
)
if (days === "invalid") {
  process.stderr.write(`${USAGE}\n`)
  process.exit(2)
}

const { records, rejections, counts, speechRejections, speechCounts, fakeCount } =
  readRecentRecords(reportUsageDir(), days, includeFake)
if (
  records.length === 0 &&
  rejections.length === 0 &&
  speechRejections.length === 0 &&
  speechCounts.length === 0
) {
  process.stdout.write(`直近${String(days)}日の記録が無い（\`~/.tsukumo/report-usage/\` を見た）\n`)
  process.exit(0)
}

process.stdout.write(
  `直近${String(days)}日のレポート数: ${String(records.length)}（${
    includeFake
      ? "疑似セッションの行も数えた"
      : `疑似セッションの行 ${String(fakeCount)} 件は除いた。含めるなら ${INCLUDE_FAKE_FLAG}`
  }）\n\n`,
)
process.stdout.write(
  table(
    "塊の種類 × レポート数",
    [...LEAF_COMPONENT_KIND_LIST, ...PAST_BLOCK_KINDS],
    records,
    (record) => record.blockKinds,
  ),
)
process.stdout.write("\n\n")
process.stdout.write(
  table(
    `塊の欄 × レポート数（${String(records.length)}件のうち）`,
    [...LEAF_COMPONENT_FIELDS, ...PAST_BLOCK_FIELDS],
    records,
    (record) => record.blockFields,
  ),
)
process.stdout.write("\n\n")
process.stdout.write(modifiedWithoutVisualSection(records))
process.stdout.write("\n\n")
process.stdout.write(figureSection(records))
process.stdout.write("\n\n")
process.stdout.write(imageOversightSection(records))
process.stdout.write("\n\n")
process.stdout.write(figureFieldSection(records))
process.stdout.write("\n\n")
process.stdout.write(countSection(records))
process.stdout.write("\n\n")
process.stdout.write(howToVerifySection(records))
process.stdout.write("\n\n")
process.stdout.write(genreSection(records.filter((record) => record.forTask)))
process.stdout.write("\n\n")
process.stdout.write(patternSection(records))
process.stdout.write("\n\n")
process.stdout.write(shortTableSection(records))
process.stdout.write("\n\n")
process.stdout.write(shapeTagSection(records))
process.stdout.write("\n\n")
process.stdout.write(sectionBlockSection(records))
process.stdout.write("\n\n")
process.stdout.write(keyFiguresSection(records.flatMap(keyFiguresRowOf)))
process.stdout.write("\n\n")
process.stdout.write(argumentCharsSection(records, rejections))
process.stdout.write("\n\n")
process.stdout.write(
  table("逃げ道の外の記法 × レポート数", MARKDOWN_NOTATIONS, records, (record) => record.notations),
)
process.stdout.write("\n\n")
process.stdout.write(
  table(
    "逃げ道の容れ物の中の記法 × レポート数",
    MARKDOWN_NOTATIONS,
    records,
    (record) => record.containedNotations,
  ),
)
process.stdout.write("\n\n")
process.stdout.write(
  table("塊の無い記法 × レポート数", ESCAPE_NOTATIONS, records, (record) => record.escapeNotations),
)
process.stdout.write("\n\n")
const unknownTotal = records.reduce((total, record) => total + record.unknownBlockCount, 0)
process.stdout.write(`知らない種類で境界で落とした塊の数（合計）: ${String(unknownTotal)}\n\n`)
process.stdout.write(
  table(
    `差し戻しの種類 × 回数（割合は \`report\` の呼び出し${String(records.length + rejections.length)}回〔受け付け${String(records.length)}＋差し戻し${String(rejections.length)}〕に対する）`,
    [
      ...REPORT_PROCEDURE_REJECTIONS,
      ...A2UI_STRUCTURE_REJECTION_REASONS,
      ...keys(omit(REPORT_REJECTION_MODES, REPORT_PROCEDURE_REJECTIONS)),
    ],
    rejections,
    (record) => record.reasons,
    records.length + rejections.length,
  ),
)
process.stdout.write("\n\n")
process.stdout.write(rejectionResolutionSection(rejections))
process.stdout.write("\n\n")
process.stdout.write(toolErrorFieldSection(rejections))
process.stdout.write("\n\n")
process.stdout.write(countedSection(records.length, counts))
process.stdout.write("\n\n")
process.stdout.write(vocabularySection(records, [...rejections, ...counts]))
process.stdout.write("\n\n")
process.stdout.write(speechRejectionSection(speechRejections))
process.stdout.write("\n\n")
process.stdout.write(speechCountSection(speechCounts))
process.stdout.write("\n")
