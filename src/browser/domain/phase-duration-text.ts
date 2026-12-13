// フェーズの行の右端に出す所要の字。「手順」の詳細のフェーズの行と、狭い画面のレーンのフェーズの行が同じ書き方で読む。

import { formatMeasured, type MeasuredTime } from "../../shared/utils/elapsed-time.ts"

/** 済んだフェーズは所要、今のフェーズは「〜」を添えた経過。まだ始まっていない・飛ばした・測れなかったフェーズは空。 */
export function phaseDurationTextOf(phase: {
  readonly state: "done" | "current" | "asking" | "upcoming"
  readonly skipped: boolean
  readonly duration: MeasuredTime
}): string {
  if (phase.skipped || phase.state === "upcoming" || phase.duration.kind !== "known") {
    return ""
  }
  const text = formatMeasured(phase.duration)
  return phase.state === "done" ? text : `${text}〜`
}
