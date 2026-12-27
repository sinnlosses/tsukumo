// 根の `Report` の `workDone`（したこと）の検査の家族。違反の型・検出・差し戻し文を持つ。

import { A2UI_ROOT_ID } from "../../../../shared/report/a2ui-report-outline.ts"
import { isBlankText } from "../../../../shared/utils/blank-text.ts"
import type { ReportDraft } from "./draft.ts"

export type WorkDoneViolation =
  /** `task` の無いレポートが書いた `workDone` の数（画面の作業の記録は `task` のあるときだけ描く）。 */
  { readonly kind: "work-done-without-task"; readonly count: number }

const WORK_DONE_KINDS: ReadonlySet<string> = new Set<WorkDoneViolation["kind"]>([
  "work-done-without-task",
])

/** `workDone` の違反を、当てはまらないもの（`count` が 0）も含めて並べる。 */
export function detectWorkDoneViolations(
  report: Pick<ReportDraft, "task" | "components">,
): readonly WorkDoneViolation[] {
  const root = report.components.find((part) => part.id === A2UI_ROOT_ID)
  const workDone = root?.component === "Report" ? (root.workDone ?? "") : ""
  const dropped = report.task.kind === "none" && !isBlankText(workDone)
  return [{ kind: "work-done-without-task", count: dropped ? 1 : 0 }]
}

export function isWorkDoneViolation(violation: {
  readonly kind: string
}): violation is WorkDoneViolation {
  return WORK_DONE_KINDS.has(violation.kind)
}

/** `workDone` の違反を、差し戻すときの1行の文面にする。 */
export function workDoneViolationMessage(violation: WorkDoneViolation): string {
  switch (violation.kind) {
    case "work-done-without-task":
      return "`task` の無い `report` の `workDone` は画面に表示されない。タスクの作業のレポートなら `task`（`id`・`name`・`outcome`）を指定し、それ以外なら `workDone` に空文字を指定して、内容は本文に記述する"
  }
}
