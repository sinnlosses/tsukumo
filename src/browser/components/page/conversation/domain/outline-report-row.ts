// やり取りの列のレポートの行（見ているやり取りの行の下、節の行の上）に出すラベルと題。

import type { MainViewTurn } from "../../../../../shared/session/main-view-shape.ts"
import { shownTextStepOf } from "./headed-section.ts"

/**
 * `final` は最終レポート、`interim` はまだ最終でない最後のレポート。
 * 本文が1つも無い（または題にできる字が無い）やり取りは `none` で、行を出さない。
 */
export type OutlineReport =
  | { readonly kind: "none" }
  | { readonly kind: "report"; readonly label: "final" | "interim"; readonly title: string }

const NO_REPORT = { kind: "none" } as const satisfies OutlineReport

/** 題はタスクのレポートならタスクの名前、無ければレポートの先頭行。レーンの中間レポートは頭に「<タスク ID> · 」を置く。 */
export function outlineReportOf(turn: MainViewTurn): OutlineReport {
  const shown = shownTextStepOf(turn)
  if (shown?.body.kind !== "text") {
    return NO_REPORT
  }
  const text = (shown.body.task.kind === "task" ? shown.body.task.name : shown.body.firstLine)
    .replace(/\s+/g, " ")
    .trim()
  if (text === "") {
    return NO_REPORT
  }
  const label = shown.mark === "final" ? "final" : "interim"
  const { finishedPhase } = shown.body
  const laneTaskId =
    label === "interim" && finishedPhase.kind === "phase" ? finishedPhase.lane?.taskId : undefined
  return {
    kind: "report",
    label,
    title: laneTaskId === undefined ? text : `${laneTaskId} · ${text}`,
  }
}
