// メインビューの本文から、描くものがあるかと節の見出しの並びを導く。

import type { PhaseTimesView } from "../../../shared/report/report-phase-time.ts"
import type { MainViewReportBody, MainViewTurn } from "../../../shared/session/main-view-shape.ts"
import { isBlankText } from "../../../shared/utils/blank-text.ts"

/**
 * 本文に描くものが1つでもあるか。
 * `report` ツールの本文は、頭・お願い・節（面の図と振り返りを含む）のどれかが残るかを面の値から数える。
 */
export function reportDrawsAnything(body: MainViewReportBody): boolean {
  if (body.kind === "markdown") {
    return !isBlankText(body.markdown)
  }
  const { a2ui } = body
  const { lead, keyFigures, checks, status } = a2ui.head
  return (
    lead.kind !== "none" ||
    keyFigures.length > 0 ||
    checks.kind !== "none" ||
    status.phaseTimes.kind !== "none" ||
    status.changedFiles.kind !== "none" ||
    !isBlankText(a2ui.favor.text) ||
    (a2ui.kind === "surface" &&
      (Object.keys(a2ui.sections).length > 0 ||
        a2ui.figure.kind === "leaves" ||
        a2ui.retrospective.kind === "leaves"))
  )
}

/** 見出しのある節の欄の ID と見出しの字。見出しの無いセクションと、`report` ツールの外の本文は数えない。 */
export function reportHeadedSections(
  body: MainViewReportBody,
): readonly { readonly id: number; readonly heading: string }[] {
  return body.kind === "markdown"
    ? []
    : body.sections.flatMap((section) =>
        section.heading === "" ? [] : [{ id: section.id, heading: section.heading }],
      )
}

/** 最終レポートの印の付いたステップが持つフェーズごとの所要時間。印・本文・頭のどれかが無ければ `none`。 */
export function finalPhaseTimesOf(turn: MainViewTurn): PhaseTimesView {
  const body = turn.steps.find((step) => step.mark === "final")?.body
  if (body === undefined || body.kind !== "text" || body.report.kind !== "regions") {
    return { kind: "none" }
  }
  return body.report.a2ui.head.status.phaseTimes
}

/** フェーズごとの所要時間だけを消した本文。ほかの欄と `markdown` はそのまま。 */
export function withoutPhaseTimes(body: MainViewReportBody): MainViewReportBody {
  if (body.kind === "markdown") {
    return body
  }
  const { a2ui } = body
  return {
    ...body,
    a2ui: {
      ...a2ui,
      head: {
        ...a2ui.head,
        status: { ...a2ui.head.status, phaseTimes: { kind: "none" } },
      },
    },
  }
}

/** 最終レポートの本文。面の頭のフェーズごとの所要時間と変更したファイルを、最終のときのものに替える。 */
export function finalReportBody(body: MainViewReportBody): MainViewReportBody {
  if (body.kind === "markdown") {
    return body
  }
  const { a2ui } = body
  return {
    ...body,
    a2ui: { ...a2ui, head: { ...a2ui.head, status: a2ui.head.finalStatus } },
  }
}
