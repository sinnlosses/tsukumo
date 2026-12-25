// 検証の行を節（主張）ごとに割り振って印にまとめる。割り振りと印の導き方はここだけが持つ。

import type {
  ReportCheckPassedRow,
  ReportCheckProblemRow,
  ReportChecksView,
} from "../../../../shared/report/report-check-view.ts"

export type ReportProofMark = "ng" | "declared" | "recorded"

export type ReportSectionProof = {
  readonly sectionId: string
  readonly mark: ReportProofMark
  /** この節に出す落ちた・止まっている・確かめていない行。 */
  readonly problems: readonly ReportCheckProblemRow[]
  /** この節に出す通った行。照らせない行も含む。 */
  readonly passed: readonly ReportCheckPassedRow[]
  /** `passed` のうち照らせた行の打った回数の合計。 */
  readonly runCount: number
}

export type ReportProofView =
  | { readonly kind: "plain" }
  | {
      readonly kind: "band"
      readonly sections: readonly ReportSectionProof[]
      readonly unboundProblems: readonly ReportCheckProblemRow[]
      readonly unboundPassed: readonly ReportCheckPassedRow[]
    }

/**
 * `sectionIds` は根の直下の節の id（本文の並び）。これに当たる `supports` を持つ行が1つも無ければ `plain`。
 * 行はどれも1か所にだけ出すので、複数の節を指す行は本文の並びで最初の節に割り振る。
 */
export function reportProofView(
  checks: ReportChecksView,
  sectionIds: readonly string[],
): ReportProofView {
  if (checks.kind === "none") {
    return { kind: "plain" }
  }
  const homeOf = (row: { readonly supports: readonly string[] }): string | undefined =>
    sectionIds.find((id) => row.supports.includes(id))
  const sections = sectionIds.flatMap((sectionId) => {
    const problems = checks.problems.filter((row) => homeOf(row) === sectionId)
    const passed = checks.passed.filter((row) => homeOf(row) === sectionId)
    if (problems.length === 0 && passed.length === 0) {
      return []
    }
    return [
      {
        sectionId,
        mark: markOf(problems, passed),
        problems,
        passed,
        runCount: passed.reduce((sum, row) => sum + row.runCount, 0),
      },
    ]
  })
  if (sections.length === 0) {
    return { kind: "plain" }
  }
  return {
    kind: "band",
    sections,
    unboundProblems: checks.problems.filter((row) => homeOf(row) === undefined),
    unboundPassed: checks.passed.filter((row) => homeOf(row) === undefined),
  }
}

function markOf(
  problems: readonly ReportCheckProblemRow[],
  passed: readonly ReportCheckPassedRow[],
): ReportProofMark {
  if (problems.some((row) => row.status === "ng")) {
    return "ng"
  }
  return problems.length === 0 && passed.every((row) => row.recorded) ? "recorded" : "declared"
}
