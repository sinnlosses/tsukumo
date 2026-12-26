import { describe, expect, it } from "vitest"

import {
  type ReportCheckInput,
  type ReportCheckRun,
  type ReportChecksView,
  reportChecksView,
} from "../../../src/shared/report/report-check-view.ts"

const UNRUN = { runs: 0, duration: { kind: "unknown" } } as const satisfies ReportCheckRun

const measured = (runs: number, milliseconds: number): ReportCheckRun => ({
  runs,
  duration: { kind: "known", milliseconds },
})

const check = (
  status: ReportCheckInput["status"],
  label: string,
  fields: Partial<Omit<ReportCheckInput, "status" | "label">> = {},
): ReportCheckInput => ({
  status,
  label,
  figure: "",
  command: "",
  detail: "",
  howToVerify: "",
  ...fields,
})

const MIXED = [
  check("unobserved", "架空の未確認", { howToVerify: "架空の確かめ方" }),
  check("ok", "架空の一（補足）", { figure: " 12 件 " }),
  check("ng", "架空の落ち", { detail: "架空の理由" }),
  check("blocked", "架空の止まり", { howToVerify: "描かない確かめ方" }),
  check("ok", "架空の二"),
]
const MIXED_RUNS = MIXED.map(() => UNRUN)

function checksOf(view: ReportChecksView): Extract<ReportChecksView, { readonly kind: "checks" }> {
  if (view.kind === "none") {
    throw new Error("値が none")
  }
  return view
}

/** 問題の行と通った行に残った label を並べ替えたもの。 */
function labelsOf(view: Extract<ReportChecksView, { readonly kind: "checks" }>): readonly string[] {
  return [
    ...view.problems.map((row) => row.label),
    ...view.passed.map((row) => row.label),
  ].toSorted()
}

describe("reportChecksView", () => {
  it("項目が無ければ none", () => {
    expect(reportChecksView([], [], { kind: "none" })).toEqual({ kind: "none" })
  })

  it("問題の行は ng → blocked → unobserved、通った行は入力の順で、総括行は状態ごとの件数を総括の順に持つ", () => {
    const view = checksOf(reportChecksView(MIXED, MIXED_RUNS, { kind: "none" }))

    expect(view.problems.map((row) => row.status)).toEqual(["ng", "blocked", "unobserved"])
    expect(view.passed.map((row) => row.label)).toEqual(["架空の一（補足）", "架空の二"])
    expect(view.summary).toEqual({
      passedCount: 2,
      problems: [
        { status: "unobserved", count: 1 },
        { status: "blocked", count: 1 },
        { status: "ng", count: 1 },
      ],
      favor: { kind: "none" },
    })
  })

  it("入力の全項目の label が、問題の行か通った行のどちらかにちょうど1回ずつ残る", () => {
    const view = checksOf(reportChecksView(MIXED, MIXED_RUNS, { kind: "none" }))
    const inputLabels = MIXED.map((each) => each.label).toSorted()
    const dropped = { ...view, passed: view.passed.slice(1) }

    expect(labelsOf(view)).toEqual(inputLabels)
    expect(labelsOf(dropped)).not.toEqual(inputLabels)
  })

  it("label の頭は最初の「（」より前、確かめ方は unobserved だけに残り、バッククォートは落ちる", () => {
    const view = checksOf(
      reportChecksView(
        [...MIXED, check("ng", "`架空の印`", { detail: "  " })],
        [...MIXED_RUNS, UNRUN],
        { kind: "none" },
      ),
    )

    expect(view.passed.map((row) => row.labelHead)).toEqual(["架空の一", "架空の二"])
    expect(view.problems.map((row) => row.howToVerify)).toEqual(["", "", "", "架空の確かめ方"])
    expect(view.problems[1]).toMatchObject({ label: "架空の印", detail: "" })
  })

  it("所要と回数は同じ添字の項目の行に付き、行の並びが入力と変わってもずれない", () => {
    const view = checksOf(
      reportChecksView(
        [
          check("unobserved", "架空の一", { command: "架空の検査A" }),
          check("ok", "架空の二", { command: "架空の検査B" }),
          check("ng", "架空の三", { command: "架空の検査C" }),
        ],
        [measured(1, 1_000), measured(2, 62_000), measured(3, 3_000)],
        { kind: "none" },
      ),
    )

    expect(view.passed.map((row) => [row.label, row.time, row.runCount])).toEqual([
      ["架空の二", "1分02秒", 2],
    ])
    expect(view.problems.map((row) => [row.label, row.time, row.runCount])).toEqual([
      ["架空の三", "3秒", 3],
      ["架空の一", "1秒", 1],
    ])
  })

  it("所要が不明の行は、打った記録があっても照らせなかった扱いで 0 回にする", () => {
    const view = checksOf(
      reportChecksView(
        [
          check("ok", "架空の一", { command: "架空の速い" }),
          check("ok", "架空の二", { command: "架空の不明" }),
          check("ng", "架空の三", { command: "  " }),
        ],
        [measured(2, 1_000), { runs: 1, duration: { kind: "unknown" } }, UNRUN],
        { kind: "none" },
      ),
    )

    expect(view.passed.map((row) => [row.time, row.recorded, row.runCount])).toEqual([
      ["1秒", true, 2],
      ["", false, 0],
    ])
    expect(view.problems.map((row) => [row.time, row.recorded, row.runCount])).toEqual([
      ["", false, 0],
    ])
    expect(view.passed.map((row) => row.viaCommand)).toEqual([true, true])
    expect(view.problems.map((row) => row.viaCommand)).toEqual([false])
  })

  it("お願いの印は渡した飛び先のまま総括行に載る", () => {
    const favor = { kind: "favor", id: "favor-toolu_fictional" } as const
    const view = checksOf(reportChecksView([check("ok", "架空の一")], [UNRUN], favor))

    expect(view.summary.favor).toEqual(favor)
  })
})
