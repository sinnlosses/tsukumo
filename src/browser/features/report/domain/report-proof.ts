// 検証の行を節（主張）ごとに割り振って印にまとめる。割り振りと印の導き方はここだけが持つ。

import type {
  ReportCheckPassedRow,
  ReportCheckProblemRow,
  ReportCheckProblemStatus,
  ReportChecksView,
} from "../../../../shared/report/report-check-view.ts"

export type ReportProofMark = "ng" | "declared" | "recorded"

export type ReportProofLayout = "slides" | "sections"

/** 行き先にする行の要素の `id`。行は値そのもので引く。 */
export type ReportProofRowIds = ReadonlyMap<ReportCheckProblemRow, string>

/** 件数の行から移れる行き先。 */
export type ReportProofJumps = {
  /** 状態ごとの最初の行の `id`。頭の一覧が先、次に節の本文の並び。 */
  readonly problems: Partial<Record<ReportCheckProblemStatus, string>>
  /** 節に結んだ行の件数（問題と通過の合計）。 */
  readonly boundCount: number
  /** 結んだ行のある最初の節の検証の行の `id`。 */
  readonly boundId: string
  readonly layout: ReportProofLayout
}

export type ReportSectionProof = {
  /** この節の検証の行の要素の `id`。行き先になる節だけが持つ。 */
  readonly id?: string
  readonly rowIds?: ReportProofRowIds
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
      readonly rowIds: ReportProofRowIds
      readonly jumps: ReportProofJumps
    }

export function reportProofLayout(
  componentNames: readonly (string | undefined)[],
): ReportProofLayout {
  return componentNames.includes("Slide") ? "slides" : "sections"
}

/**
 * `sectionIds` は根の直下の節の id（本文の並び）。これに当たる `supports` を持つ行が1つも無ければ `plain`。
 * 行はどれも1か所にだけ出すので、複数の節を指す行は本文の並びで最初の節に割り振る。
 * `anchor.idPrefix` は行き先の `id` の前置き。画面に並ぶレポートの間で重ならない値を渡す。
 */
export function reportProofView(
  checks: ReportChecksView,
  sectionIds: readonly string[],
  anchor: { readonly idPrefix: string; readonly layout: ReportProofLayout },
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
  const [firstSection] = sections
  if (firstSection === undefined) {
    return { kind: "plain" }
  }
  const unboundProblems = checks.problems.filter((row) => homeOf(row) === undefined)
  const inScreenOrder = [...unboundProblems, ...sections.flatMap((section) => section.problems)]
  const targets = checks.summary.problems.flatMap(({ status }) => {
    const row = inScreenOrder.find((candidate) => candidate.status === status)
    return row === undefined ? [] : [{ status, row, id: `${anchor.idPrefix}-${status}` }]
  })
  const rowIds: ReportProofRowIds = new Map(targets.map(({ row, id }) => [row, id]))
  const boundId = `${anchor.idPrefix}-section`
  return {
    kind: "band",
    sections: sections.map((section) => ({
      ...section,
      rowIds,
      ...(section === firstSection ? { id: boundId } : {}),
    })),
    unboundProblems,
    unboundPassed: checks.passed.filter((row) => homeOf(row) === undefined),
    rowIds,
    jumps: {
      problems: Object.fromEntries(targets.map(({ status, id }) => [status, id])),
      boundCount: sections.reduce(
        (sum, section) => sum + section.problems.length + section.passed.length,
        0,
      ),
      boundId,
      layout: anchor.layout,
    },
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
