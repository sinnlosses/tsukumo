// 畳んだやり取りのカードに出す値。

import { plainInlineMarkdown } from "../../../../../../../shared/report/report-inline-markdown.ts"
import {
  type MainViewStep,
  type MainViewStepBody,
  type MainViewTurn,
  turnAsides,
} from "../../../../../../domain/main-view/main-view-shape.ts"
import { turnRequestLines } from "../../../../../../domain/main-view/turn-title.ts"
import { splitConclusion } from "../../../../../../domain/report/split-conclusion.ts"
import { turnFailureLabel } from "../../../../../../domain/turn-failure-label.ts"
import { answerText } from "./question-answer-post.ts"

export type FoldedTurn = {
  readonly request: string
  readonly conclusion: FoldedConclusion
  readonly counts: FoldedTurnCounts
}

/** `interrupted` の `text` は、中間レポートが無ければ空。`none` は本文も回答も無い。 */
export type FoldedConclusion =
  | { readonly kind: "failed" | "interrupted" | "answered" | "text"; readonly text: string }
  | { readonly kind: "none" }

/** 最終レポートの図・表と画像、やり取りの補足の件数。画像は `figures` に数えない。 */
export type FoldedTurnCounts = {
  readonly figures: number
  readonly images: number
  readonly asides: number
}

const NO_REQUEST_TEXT = "（依頼なし）"
const ATTACHMENT_ONLY_TEXT = "（添付だけの依頼）"

const IMAGE_COMPONENTS: ReadonlySet<string> = new Set(["Picture", "Shots"])

export function foldedTurnOf(turn: MainViewTurn): FoldedTurn {
  return {
    request: requestTextOf(turn),
    conclusion: conclusionOf(turn),
    counts: { ...figureCountsOf(finalReportOf(turn)), asides: turnAsides(turn).length },
  }
}

function requestTextOf(turn: MainViewTurn): string {
  if (turn.request === undefined) {
    return NO_REQUEST_TEXT
  }
  const lines = turnRequestLines(turn.request)
  return lines.length === 0 ? ATTACHMENT_ONLY_TEXT : lines.join("\n")
}

function conclusionOf(turn: MainViewTurn): FoldedConclusion {
  switch (turn.failure.kind) {
    case "failed":
      return { kind: "failed", text: turnFailureLabel(turn.failure.failure) }
    case "interrupted":
      return { kind: "interrupted", text: gistOf(turn.steps.findLast(isReportStep)) }
    case "none": {
      const text = gistOf(turn.steps.findLast((step) => step.body.kind === "text"))
      return text === "" ? answeredConclusionOf(turn) : { kind: "text", text }
    }
  }
}

function isReportStep(step: MainViewStep): boolean {
  return step.origin.kind === "tool-report" || step.origin.kind === "phase-summary"
}

/** レポートは結論の1文目、ほかの本文は先頭行。本文が無ければ空。 */
function gistOf(step?: MainViewStep): string {
  if (step?.body.kind !== "text") {
    return ""
  }
  return plainInlineMarkdown(
    step.body.report.kind === "markdown"
      ? firstLineOf(step.body.report.markdown)
      : (leadSentenceOf(step.body.report) ?? step.body.firstLine),
  )
}

type ReportRegions = Extract<
  Extract<MainViewStepBody, { readonly kind: "text" }>["report"],
  { readonly kind: "regions" }
>

function leadSentenceOf(report: ReportRegions): string | undefined {
  const { lead } = report.a2ui.head
  return lead.kind === "none" ? undefined : splitConclusion(lead.text).first
}

function firstLineOf(markdown: string): string {
  const line = markdown.split("\n").find((raw) => raw.trim() !== "") ?? ""
  return line.trim().replace(/^#{1,6}\s+/, "")
}

function answeredConclusionOf(turn: MainViewTurn): FoldedConclusion {
  const answers = turn.steps
    .flatMap((step) => step.actions)
    .flatMap((action) => (action.kind === "question" ? action.answers : []))
    .map(answerText)
    .filter((text) => text !== "")
  const first = answers[0]
  if (first === undefined) {
    return { kind: "none" }
  }
  return {
    kind: "answered",
    text: answers.length === 1 ? first : `${first} ほか ${String(answers.length - 1)}問`,
  }
}

function finalReportOf(turn: MainViewTurn): MainViewStep | undefined {
  return turn.steps.find((step) => step.mark === "final" && step.origin.kind === "tool-report")
}

function figureCountsOf(step?: MainViewStep): Pick<FoldedTurnCounts, "figures" | "images"> {
  const surface =
    step?.body.kind === "text" && step.body.report.kind === "regions"
      ? step.body.report.a2ui
      : undefined
  if (surface?.kind !== "surface") {
    return { figures: 0, images: 0 }
  }
  const drawn = surface.components.filter((part) => surface.leafValues[part.id] !== undefined)
  const images = drawn.filter((part) => IMAGE_COMPONENTS.has(part.component))
  const captioned = drawn.filter(
    (part) =>
      !IMAGE_COMPONENTS.has(part.component) &&
      surface.leafValues[part.id]?.captionNumber.kind !== "none",
  )
  return { figures: captioned.length, images: images.length }
}
