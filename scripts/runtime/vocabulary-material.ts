// 語彙の計測の集計を、7日ごとの振り返りの材料（設定 `weekly_material`）として標準出力に出す。
// 標準出力は先頭語の行だけで、列はタブ区切り。疑似セッションの行は既定で除く。
//
// 使い方:
//   node scripts/runtime/vocabulary-material.ts                  # 直近28日
//   node scripts/runtime/vocabulary-material.ts --days 14        # 直近14日
//   node scripts/runtime/vocabulary-material.ts --include-fake   # 疑似セッションの行も数える
//
// 出力の行（この順）:
//   PERIOD     <日数>d  <開始日>  <終了日>
//   MEASURED   <項目名>  <検出した行の数>   計測の段階の語。多い順に上位10件
//   REJECTED   <項目名>  <差し戻しの回数>   差し戻しの段階の語。多い順に上位10件
//   USER       <語数>  <検出数の合計>   語彙表に無い、利用者が登録した語。語そのものは出さない
//   WEEK       <月曜の日付>  <呼び出しの数>  <和語の動詞の数>  <サ変の数>  <和語率>  <語彙が理由の差し戻しの回数>
//              期間の週を全部出す。述語の数を記録した行が無い週の3つの値と、和語の動詞もサ変も無い週の和語率は -
//   REJECTED_WEEK  <項目名>  <週ごとの差し戻しの回数>…   REJECTED の上位10件の、WEEK の行と同じ週の並び
//   CANDIDATE  <種類>  <項目名>  <回数>  <提案>   ドラフトの候補。種類は measured・rejected・unreduced
//              unreduced は REJECTED_WEEK の直近4週のどの週も1回以上あり、減っていない語（回数は直近の週）
//   CANDIDATE  user  <語数>  <提案>   利用者が登録した語が1語以上あるときだけ
//   EMPTY      <先頭語>   該当なし。記録の行が1つも無ければ EMPTY PERIOD の1行だけ
//
// 利用者が登録した語の綴りは、出力にも例外の文面にも出さない。

import process from "node:process"

import { tsukumoHomePath } from "../../src/server/adapter/tsukumo-home.ts"
import { reportUsageDir } from "../../src/server/report/adapter/report-usage-log.ts"
import { readUserPlainWords } from "../../src/server/report/adapter/user-plain-word-file.ts"
import { PLAIN_WORDS } from "../../src/server/report/core/rules/plain-word.ts"
import { parseDaysOption } from "../shared/days-option.ts"
import { readRecentRecords } from "./read-recent-usage.ts"
import { vocabularyMaterialLines } from "./vocabulary-material-section.ts"

const USAGE = `使い方:
  node scripts/runtime/vocabulary-material.ts             # 直近28日
  node scripts/runtime/vocabulary-material.ts --days <日数>
  node scripts/runtime/vocabulary-material.ts --include-fake  # 疑似セッションの行も数える`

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

const { startDate, endDate, records, rejections, speechRejections, speechCounts } =
  readRecentRecords(reportUsageDir(), days, includeFake)
const unlistedUserWordCount = readUserPlainWords(tsukumoHomePath("userPlainWords")).filter(
  (word) => !PLAIN_WORDS.some((listed) => listed.spelling === word),
).length

process.stdout.write(
  `${vocabularyMaterialLines({
    days,
    startDate,
    endDate,
    accepted: records,
    rejected: rejections,
    speechRejected: speechRejections,
    speechCounted: speechCounts,
    unlistedUserWordCount,
  }).join("\n")}\n`,
)
