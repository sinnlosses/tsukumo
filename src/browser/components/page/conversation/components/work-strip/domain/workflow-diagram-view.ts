// ワークフローの図を描くための字。帯の読み上げの名前と末尾の語。

import type { AgentBand, BandTail } from "./band-group.ts"
import { stopReasonWordOf } from "./lane-stop-reason.ts"

const RUNNING_WORD = "作業中"

/** 帯の読み上げの名前「<名札>、<モデル>、<末尾の語>」。モデルが空なら抜く。 */
export function agentBandLabelOf(band: AgentBand): string {
  return [band.name, band.model, bandTailWordOf(band.tail)].filter((part) => part !== "").join("、")
}

/** 工程表のバッジの読み上げの名前「<名札>、<種類の全名>、<モデル>、やり直し、<状態の語>」。空の項は抜く。作業中は経過だけでなく語も言う。 */
export function sheetBandLabelOf(band: AgentBand): string {
  const { tail } = band
  return [
    band.name,
    band.agentType ?? "",
    band.model,
    band.redo ? "やり直し" : "",
    tail.kind === "running" && tail.elapsed !== undefined
      ? `${RUNNING_WORD} ${tail.elapsed}`
      : bandTailWordOf(tail),
  ]
    .filter((part) => part !== "")
    .join("、")
}

/** 帯の末尾の語。作業中は経過（持たなければ「作業中」）、済みは所要（測れなければ「済み」）、失敗は止めた事情の語。 */
export function bandTailWordOf(tail: BandTail): string {
  switch (tail.kind) {
    case "running":
      return tail.elapsed ?? RUNNING_WORD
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
