// やり取りの列のレポートの行（見ているやり取りの行の下、節の行の上）に出すラベルと題。

import type { MainViewTurn } from "../../../../../shared/session/main-view-shape.ts"
import { clipWithEllipsis } from "../../../../../shared/utils/clip-text.ts"
import { MAX_STEP_SUMMARY_LENGTH } from "../../../../domain/main-view/main-view-step.ts"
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
  const text = collapseSpaces(
    shown.body.task.kind === "task" ? shown.body.task.name : shown.body.firstLine,
  )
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

/** レポートの行の題が見出しと同じ字か。先頭行の長さの上限で切れた題も、その見出しから切った字なら同じとみなす。 */
export function isReportTitleHeading(title: string, heading: string): boolean {
  const text = collapseSpaces(heading)
  return title === text || title === clipWithEllipsis(text, MAX_STEP_SUMMARY_LENGTH)
}

function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}
