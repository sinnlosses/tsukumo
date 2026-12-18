// 最終レポートの頭に出す依頼と日時の字。書き出した文書の表紙の帯と、会話の画面の紙の頭の行が同じ形で出す。

/** 空でない最初の行（前後の空白を除く）。無ければ空の文字列。 */
export function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line !== "") ?? ""
  )
}

/** `YYYY-MM-DD HH:mm`。 */
export function displayTime(time: Temporal.PlainDateTime): string {
  return time.toString({ smallestUnit: "minute" }).replace("T", " ")
}
