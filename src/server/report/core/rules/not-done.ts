// 根の `Report` の `notDone`（やっていないこと）の検査の家族。違反の型・検出・差し戻し文を持つ。

import { A2UI_ROOT_ID } from "../../../../shared/report/a2ui-report-outline.ts"
import { drawnLeaves, type ReportOutline } from "../../../../shared/report/report-outline.ts"
import type { ReportDraft } from "./draft.ts"

export type NotDoneViolation =
  /** `notDone` の項目のうち、描く `HaltPoint` の `steps` の未着手・停止の段階の `name` を含むものの数。 */
  { readonly kind: "not-done-repeats-halt-step"; readonly count: number }

const NOT_DONE_KINDS: ReadonlySet<string> = new Set<NotDoneViolation["kind"]>([
  "not-done-repeats-halt-step",
])

/** `notDone` の違反を、当てはまらないもの（`count` が 0）も含めて並べる。 */
export function detectNotDoneViolations(
  report: Pick<ReportDraft, "task" | "components">,
  outline: ReportOutline,
): readonly NotDoneViolation[] {
  const root = report.components.find((part) => part.id === A2UI_ROOT_ID)
  const items = root?.component === "Report" ? (root.notDone ?? []) : []
  const haltStepNames = unfinishedHaltStepNames(outline)
  const repeated = items.filter((item) => haltStepNames.some((name) => item.includes(name)))
  return [{ kind: "not-done-repeats-halt-step", count: repeated.length }]
}

export function isNotDoneViolation(violation: {
  readonly kind: string
}): violation is NotDoneViolation {
  return NOT_DONE_KINDS.has(violation.kind)
}

/** `notDone` の違反を、差し戻すときの1行の文面にする。 */
export function notDoneViolationMessage(violation: NotDoneViolation): string {
  switch (violation.kind) {
    case "not-done-repeats-halt-step":
      return "`notDone` の項目が `HaltPoint` の `steps` の未着手・停止の段階と重複している。段階の並びは `HaltPoint` が描画するので、`notDone` から除外する"
  }
}

function unfinishedHaltStepNames(outline: ReportOutline): readonly string[] {
  return drawnLeaves(outline).flatMap((leaf) =>
    leaf.component === "HaltPoint"
      ? leaf.steps.filter((step) => step.state !== "done").map((step) => step.name)
      : [],
  )
}
