import { describe, expect, it } from "vitest"

import {
  doneSegmentCountOf,
  workSegmentsOf,
} from "../../../../../../src/browser/components/page/conversation/domain/work-segment.ts"
import type {
  LatestWorkPlan,
  WorkPlan,
  WorkPlanEntry,
} from "../../../../../../src/shared/session/work-plan.ts"

function planOf(phases: readonly WorkPlanEntry[], rest: Partial<WorkPlan> = {}): LatestWorkPlan {
  return {
    kind: "planned",
    phases,
    phaseIds: [],
    current: 0,
    finishedInGroup: [],
    phaseSummary: "",
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
    ...rest,
  }
}

const WORKING = { asking: false, finished: false }

describe("workSegmentsOf", () => {
  it("並列のフェーズは今が2つでも区間1つで、位置は1つ、読み上げの名前は済んでいないフェーズを「・」でつなぐ", () => {
    const { segments, position } = workSegmentsOf(
      planOf(["フェーズA", ["フェーズB", "フェーズC"], "フェーズD", "フェーズE"], {
        current: 1,
        finishedInGroup: [],
      }),
      WORKING,
    )

    expect(segments).toHaveLength(4)
    expect(position).toEqual({ kind: "shown", text: "2/4" })
    expect(segments[1]?.label).toBe("フェーズ 2/4 フェーズB・フェーズC（いま）")
    expect(segments[0]?.label).toBe("フェーズ 1/4 フェーズA（済み）")
    expect(segments[2]?.label).toBe("フェーズ 3/4 フェーズD（これから）")
  })

  it("並列の中で1つ済んだら、読み上げの名前は残りのフェーズだけ", () => {
    const { segments } = workSegmentsOf(
      planOf([["フェーズB", "フェーズC"], "フェーズD"], {
        current: 0,
        finishedInGroup: ["フェーズB"],
      }),
      WORKING,
    )

    expect(segments[0]?.label).toBe("フェーズ 1/2 フェーズC（いま）")
  })

  it("範囲が未定のあいだ、範囲は区間1つで、名前はその要素の名前のまま", () => {
    const { segments, position } = workSegmentsOf(
      planOf(["架空の計画", "架空のフェーズ", "架空のレビュー"], {
        current: 1,
        delegatedRange: { kind: "pending", first: 1 },
      }),
      WORKING,
    )

    expect(segments).toHaveLength(3)
    expect(segments[1]?.label).toBe("フェーズ 2/3 架空のフェーズ（いま）")
    expect(position).toEqual({ kind: "shown", text: "2/3" })
  })

  it("ワークプランの無いターンは区間1つで位置を出さない", () => {
    const { segments, position } = workSegmentsOf({ kind: "none" }, WORKING)

    expect(segments).toHaveLength(1)
    expect(segments[0]?.state).toBe("current")
    expect(position).toEqual({ kind: "none" })
  })

  it("12フェーズで今が8つ目なら、区間12・位置「8/12」", () => {
    const names = Array.from({ length: 12 }, (_, index) => `フェーズ${String(index + 1)}`)
    const { segments, position } = workSegmentsOf(planOf(names, { current: 7 }), WORKING)

    expect(segments).toHaveLength(12)
    expect(segments.filter((segment) => segment.state === "done")).toHaveLength(7)
    expect(position).toEqual({ kind: "shown", text: "8/12" })
  })

  it("全部済んだら位置を出さず、区間は全部済み", () => {
    const { segments, position } = workSegmentsOf(
      planOf(["フェーズA", "フェーズB"], { current: 2 }),
      {
        asking: false,
        finished: true,
      },
    )

    expect(segments.map((segment) => segment.state)).toEqual(["done", "done"])
    expect(position).toEqual({ kind: "none" })
  })

  it("途中で閉じたワークプランでも、完了の帯は位置を出さず区間は全部済み", () => {
    const { segments, position } = workSegmentsOf(
      planOf(["フェーズA", "フェーズB", "フェーズC", "フェーズD"], { current: 1 }),
      { asking: false, finished: true },
    )

    expect(segments.map((segment) => segment.state)).toEqual(["done", "done", "done", "done"])
    expect(position).toEqual({ kind: "none" })
  })

  it("答え待ちのとき、今の区間は asking", () => {
    const { segments } = workSegmentsOf(planOf(["フェーズA", "フェーズB"]), {
      asking: true,
      finished: false,
    })

    expect(segments.map((segment) => segment.state)).toEqual(["asking", "upcoming"])
  })
})

describe("doneSegmentCountOf", () => {
  it("今の位置が済んだ区間の数で、ワークプランが無ければ 0", () => {
    expect(
      doneSegmentCountOf(
        planOf(["フェーズA", ["フェーズB", "フェーズC"], "フェーズD"], { current: 2 }),
      ),
    ).toBe(2)
    expect(doneSegmentCountOf({ kind: "none" })).toBe(0)
  })
})
