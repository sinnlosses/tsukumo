// 測った経過時間の形と、経過秒を読む文字列にする書式。

/** 測った経過時間。測れなかったときは `unknown`。 */
export type MeasuredTime =
  | { readonly kind: "known"; readonly milliseconds: number }
  | { readonly kind: "unknown" }

const ZERO = { kind: "known", milliseconds: 0 } as const satisfies MeasuredTime

/** 区間の足し算。区間が無いか、1つでも `unknown` なら `unknown`。 */
export function totalOf(durations: readonly MeasuredTime[]): MeasuredTime {
  if (durations.length === 0) {
    return { kind: "unknown" }
  }
  return durations.reduce<MeasuredTime>(sumOf, ZERO)
}

/** 2つの経過時間の足し算。どちらかが `unknown` なら `unknown`。 */
export function sumOf(left: MeasuredTime, right: MeasuredTime): MeasuredTime {
  return left.kind === "known" && right.kind === "known"
    ? { kind: "known", milliseconds: left.milliseconds + right.milliseconds }
    : { kind: "unknown" }
}

/** 測った経過時間を表示用の文字列にする。測れなかったら「不明」。 */
export function formatMeasured(time: MeasuredTime): string {
  return time.kind === "known" ? formatElapsed(Math.round(time.milliseconds / 1000)) : "不明"
}

/** 秒数を「M:SS」の形にする（分は 60 を超えても繰り上げない）。秒への丸めは呼ぶ側が持つ。 */
export function formatMinutesSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  return `${String(minutes)}:${String(totalSeconds % 60).padStart(2, "0")}`
}

const MINUTE_SECONDS = 60
const HOUR_SECONDS = 3600

/** 秒数を表示用の文字列にする（60秒未満は `N秒`、1時間未満は `M分SS秒`、以降は秒を切り捨てた `H時間MM分`。時は日へ繰り上げない）。 */
export function formatElapsed(totalSeconds: number): string {
  if (totalSeconds < MINUTE_SECONDS) {
    return `${String(totalSeconds)}秒`
  }
  if (totalSeconds < HOUR_SECONDS) {
    const minutes = Math.floor(totalSeconds / MINUTE_SECONDS)
    const seconds = totalSeconds % MINUTE_SECONDS
    return `${String(minutes)}分${String(seconds).padStart(2, "0")}秒`
  }
  const hours = Math.floor(totalSeconds / HOUR_SECONDS)
  const minutes = Math.floor((totalSeconds % HOUR_SECONDS) / MINUTE_SECONDS)
  return `${String(hours)}時間${String(minutes).padStart(2, "0")}分`
}
