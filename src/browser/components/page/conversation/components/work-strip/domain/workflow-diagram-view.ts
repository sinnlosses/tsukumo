// ワークフローの図を描くための字。帯の読み上げの名前と末尾の語。

import type { AgentBand, BandTail } from "./band-group.ts"
import { stopReasonWordOf } from "./lane-stop-reason.ts"

/** 帯の読み上げの名前「<名札>、<モデル>、<末尾の語>」。モデルが空なら抜く。 */
export function agentBandLabelOf(band: AgentBand): string {
  return [band.name, band.model, bandTailWordOf(band.tail)].filter((part) => part !== "").join("、")
}

/** 帯の末尾の語。済みは所要（測れなければ「済み」）、失敗は止めた事情の語。 */
export function bandTailWordOf(tail: BandTail): string {
  switch (tail.kind) {
    case "running":
      return "作業中"
    case "waiting":
      return "待ち"
    case "done":
      return tail.elapsed === "" ? "済み" : tail.elapsed
    case "sentBack":
      return "差し戻し"
    case "failed":
      return stopReasonWordOf(tail.reason)
    case "stopped":
      return "止まった"
  }
}
