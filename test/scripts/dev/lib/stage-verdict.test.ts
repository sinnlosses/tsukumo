// `STAGE` 行の4値の決め方（0件・終了コード2・錠の待ち切れ・stopped の境界）を検証する。

import { describe, expect, test } from "vitest"

import { e2eStage, FULL_STAGE_NAMES, planStages } from "../../../../scripts/dev/lib/check-stage.ts"
import {
  formatStageLines,
  ranStageVerdict,
  type RanStage,
  withDroppedStages,
} from "../../../../scripts/dev/lib/stage-verdict.ts"

function ran(overrides: Partial<RanStage>): RanStage {
  return {
    name: "test",
    status: 0,
    stopped: false,
    lockTimedOut: false,
    selectedTestCount: 10,
    ...overrides,
  }
}

describe("ranStageVerdict", () => {
  test.each([
    ["終了コード0でテストが選ばれていれば pass", {}, "pass"],
    [
      "レポートを書かないフェーズは数が分からないので、終了コード0なら pass",
      { name: "lint", selectedTestCount: undefined },
      "pass",
    ],
    ["終了コードが0でなければ fail", { status: 1 }, "fail"],
    ["選ばれたテストが0件で終了コード0なら unobserved", { selectedTestCount: 0 }, "unobserved"],
    ["0件でも終了コードが0でなければ fail", { status: 1, selectedTestCount: 0 }, "fail"],
    ["E2E の終了コード2は blocked", { name: "test:e2e", status: 2 }, "blocked"],
    ["E2E 以外の終了コード2は fail", { name: "lint", status: 2 }, "fail"],
    ["錠の待ち切れは blocked", { name: "test:e2e", status: 1, lockTimedOut: true }, "blocked"],
    [
      "止めたフェーズは blocked にせず unobserved",
      { name: "test:e2e", status: 2, stopped: true },
      "unobserved",
    ],
  ] as const)("%s", (_label, overrides, expected) => {
    expect(ranStageVerdict(ran(overrides))).toBe(expected)
  })
})

describe("withDroppedStages", () => {
  function passAll(names: readonly string[]) {
    return names.map((name) => ({ name, verdict: "pass" as const }))
  }
  function verdictsOf(plan: ReturnType<typeof planStages>) {
    return withDroppedStages(FULL_STAGE_NAMES, passAll(plan.stages.map((stage) => stage.name)))
  }

  test("E2E を選ばなかった変更では test:e2e が unobserved で並ぶ", () => {
    const plan = planStages(["src/server/a.ts"], () => [], false)
    expect(verdictsOf(plan)).toEqual([
      ...passAll(["typecheck", "lint", "architecture-map", "format:check", "token-limit", "test"]),
      { name: "test:e2e", verdict: "unobserved" },
    ])
  })

  test("文書だけの変更では落とした5フェーズが全フェーズの順で unobserved、文書の検査は後ろに足される", () => {
    const plan = planStages(["README.md"], () => [], false)
    expect(verdictsOf(plan)).toEqual([
      { name: "typecheck", verdict: "unobserved" },
      { name: "lint", verdict: "unobserved" },
      { name: "architecture-map", verdict: "unobserved" },
      { name: "format:check", verdict: "pass" },
      { name: "token-limit", verdict: "pass" },
      { name: "test", verdict: "unobserved" },
      { name: "test:e2e", verdict: "unobserved" },
      { name: "test:document", verdict: "pass" },
    ])
  })

  test("7フェーズすべてを計画したときは落としたフェーズが無い", () => {
    const plan = planStages([], () => [e2eStage([])], true)
    expect(verdictsOf(plan)).toEqual(passAll(FULL_STAGE_NAMES))
  })

  test("計画の値はそのまま残す", () => {
    expect(withDroppedStages(["a", "b"], [{ name: "b", verdict: "fail" }])).toEqual([
      { name: "a", verdict: "unobserved" },
      { name: "b", verdict: "fail" },
    ])
  })
})

describe("formatStageLines", () => {
  test("フェーズの順に1フェーズ1行のタブ区切りにする", () => {
    expect(
      formatStageLines(
        [
          { name: "lint", verdict: "pass" },
          { name: "test:e2e", verdict: "blocked" },
        ],
        [],
      ),
    ).toEqual(["STAGE\tlint\tpass", "STAGE\ttest:e2e\tblocked"])
  })

  test("bail が発火したフェーズは、その行の次に bailed の行を足す", () => {
    expect(
      formatStageLines(
        [
          { name: "test", verdict: "pass" },
          { name: "test:e2e", verdict: "fail" },
        ],
        ["test:e2e"],
      ),
    ).toEqual(["STAGE\ttest\tpass", "STAGE\ttest:e2e\tfail", "STAGE\ttest:e2e\tbailed"])
  })
})
