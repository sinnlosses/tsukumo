import { describe, expect, expectTypeOf, it } from "vitest"

import {
  type ReportProofView,
  reportProofView,
} from "../../../../../src/browser/features/report/domain/report-proof.ts"
import {
  type ReportCheckInput,
  reportChecksView,
} from "../../../../../src/shared/report/report-check-view.ts"
import type { MeasuredTime } from "../../../../../src/shared/utils/elapsed-time.ts"

// command が "照合" で始まる行だけ、同じやり取りの記録と照らせた扱いにする
const duration = (command: string): MeasuredTime =>
  command.startsWith("照合") ? { kind: "known", milliseconds: 3000 } : { kind: "unknown" }

const check = (
  status: ReportCheckInput["status"],
  label: string,
  supports: readonly string[],
  recorded = false,
): ReportCheckInput => ({
  status,
  label,
  figure: "",
  command: recorded ? "照合 架空のコマンド" : "",
  detail: "",
  howToVerify: "",
  supports,
})

const proofOf = (
  checks: readonly ReportCheckInput[],
  sectionIds: readonly string[] = ["a", "b", "c"],
) =>
  reportProofView(
    reportChecksView(checks, duration, { kind: "none" }, () => 1),
    sectionIds,
  )

function bandOf(view: ReturnType<typeof proofOf>) {
  if (view.kind === "plain") {
    throw new Error("値が plain")
  }
  return view
}

describe("reportProofView", () => {
  it("全部が ok で全部照らせた節は記録あり", () => {
    const view = bandOf(
      proofOf([check("ok", "架空の一", ["a"], true), check("ok", "架空の二", ["b"], true)]),
    )
    expect(view.sections.map((section) => section.mark)).toEqual(["recorded", "recorded"])
    expect(view.sections[0]?.passed).toHaveLength(1)
  })

  it("目盛りの帯のための値（ticks・counts・claimCount）は持たない", () => {
    expectTypeOf<keyof Extract<ReportProofView, { kind: "band" }>>().toEqualTypeOf<
      "kind" | "sections" | "unboundPassed" | "unboundProblems"
    >()
  })

  it("節の打った回数は、記録の行の回数の合計", () => {
    const view = bandOf(
      proofOf([check("ok", "架空の一", ["a"], true), check("ok", "架空の二", ["a"], true)]),
    )
    expect(view.sections[0]?.runCount).toBe(2)
  })

  it("照らせない ok がある節は declared", () => {
    const view = bandOf(proofOf([check("ok", "架空の一", ["a"], false)]))
    expect(view.sections[0]?.mark).toBe("declared")
    expect(view.sections[0]?.passed.map((row) => row.label)).toEqual(["架空の一"])
  })

  it("declared と記録ありが混ざると、節ごとの印は節の並びのまま持つ", () => {
    const view = bandOf(
      proofOf([check("ok", "架空の一", ["a"], true), check("ok", "架空の二", ["b"], false)]),
    )
    expect(view.sections.map((section) => section.mark)).toEqual(["recorded", "declared"])
  })

  it("ng を含む節は落ちた", () => {
    const view = bandOf(
      proofOf([check("ok", "架空の一", ["a"], true), check("ng", "架空の落ち", ["b"])]),
    )
    expect(view.sections.map((section) => section.mark)).toEqual(["recorded", "ng"])
  })

  it("unobserved だけ・blocked だけの節は declared", () => {
    const view = bandOf(
      proofOf([
        check("unobserved", "架空の未確認", ["a"]),
        check("blocked", "架空の止まり", ["b"]),
      ]),
    )
    expect(view.sections.map((section) => section.mark)).toEqual(["declared", "declared"])
  })

  it("1つの節に複数の行が結ばれ1つが ng なら落ちた", () => {
    const view = bandOf(
      proofOf([check("ok", "架空の一", ["a"], true), check("ng", "架空の落ち", ["a"])]),
    )
    expect(view.sections).toHaveLength(1)
    expect(view.sections[0]?.mark).toBe("ng")
  })

  it("複数の節を指す行は、本文の並びで最初の節にだけ載る", () => {
    const view = bandOf(proofOf([check("ok", "架空の一", ["b", "a"], true)]))
    expect(view.sections.map((section) => section.sectionId)).toEqual(["a"])
  })

  it("supports が空・当たらない id の行は結ばれていない行に残り、当たる行が無ければ plain", () => {
    const view = bandOf(
      proofOf([
        check("ok", "架空の一", ["a"], true),
        check("ok", "架空の二", [], true),
        check("ng", "架空の落ち", ["zzz"]),
      ]),
    )
    expect(view.unboundPassed.map((row) => row.label)).toEqual(["架空の二"])
    expect(view.unboundProblems.map((row) => row.label)).toEqual(["架空の落ち"])
    expect(proofOf([check("ok", "架空の二", [], true)]).kind).toBe("plain")
    expect(proofOf([check("ok", "架空の二", ["zzz"], true)]).kind).toBe("plain")
  })

  it("どの行も、節の行か結ばれていない行にちょうど1回現れ、件数が総括と一致する", () => {
    const checks = [
      check("ok", "架空の一", ["a"], true),
      check("ok", "架空の照らせない通過", ["a", "b"]),
      check("ng", "架空の落ち", ["b"]),
      check("blocked", "架空の止まり", ["c", "a"]),
      check("ok", "架空の二", [], true),
      check("unobserved", "架空の未確認", ["zzz"]),
    ]
    const view = bandOf(proofOf(checks))
    const seen = [
      ...view.sections.flatMap((section) => [...section.problems, ...section.passed]),
      ...view.unboundProblems,
      ...view.unboundPassed,
    ].map((row) => row.label)
    expect(seen.toSorted()).toEqual(checks.map((input) => input.label).toSorted())
  })
})
