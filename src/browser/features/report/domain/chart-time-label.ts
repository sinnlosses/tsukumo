// グラフの項目名が、日付か時刻として読めるかの判定。

const YEAR = String.raw`\d{4}`
const MONTH = String.raw`(?:0?[1-9]|1[0-2])`
const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`
const HOUR = String.raw`(?:[01]?\d|2[0-4])`
const MINUTE = String.raw`[0-5]\d`

const DATE = [
  `${YEAR}[-/]${MONTH}(?:[-/]${DAY})?`,
  `${MONTH}/${DAY}`,
  `(?:${YEAR}年)?${MONTH}月(?:${DAY}日)?`,
  `${YEAR}年`,
  `${DAY}日`,
].join("|")
const TIME = `(?:午前|午後)?(?:${HOUR}:${MINUTE}(?::${MINUTE})?|${HOUR}時(?:${MINUTE}分|半|台)?)`
const WEEKDAY = String.raw`\([月火水木金土日](?:曜日?)?\)`
const MOMENT = `(?:(?:${DATE})(?:${WEEKDAY})?(?:T?${TIME})?|${TIME})`
const TO = "[〜~–-]"

const TIME_LABEL = new RegExp(
  `^(?:${[
    // 範囲の後ろは月を省ける（`12/1〜7`）。後ろの無い範囲（`12/1〜`）も受ける
    `${MOMENT}(?:${TO}(?:${MOMENT}|${DAY})?)?`,
    // 前の単位を省いた範囲（`12月1〜7日`・`9〜10時`）
    `(?:${YEAR}年)?${MONTH}月${DAY}${TO}${DAY}日`,
    `(?:午前|午後)?${HOUR}${TO}${HOUR}時`,
  ].join("|")})$`,
  "u",
)

/** 項目名が全部、日付か時刻（`YYYY-MM-DD`・`12/22`・`12月22日(火)`・`午前9時`・`9:00`）か、その範囲（`12/1〜12/7`）として読めるか。 */
export function areTimeLabels(labels: readonly string[]): boolean {
  return (
    labels.length > 0 &&
    labels.every((label) => TIME_LABEL.test(label.normalize("NFKC").replaceAll(/\s+/gu, "")))
  )
}
