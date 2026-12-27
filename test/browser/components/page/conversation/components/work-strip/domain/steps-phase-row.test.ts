import { describe, expect, it } from "vitest"

import { stepsPhaseRowsOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/steps-phase-row.ts"
import type { PhaseRecap } from "../../../../../../../../src/browser/components/page/conversation/domain/phase-recap.ts"
import type { CurrentWorkStepGroup } from "../../../../../../../../src/browser/features/current-work/current-work-step.ts"
import type {
  WorkSegmentState,
  WorkStripSegment,
} from "../../../../../../../../src/shared/session/work-segment.ts"

function segment(
  indexes: readonly number[],
  state: WorkSegmentState,
  skipped = false,
): WorkStripSegment {
  return {
    key: `segment-${String(indexes[0])}`,
    state,
    label: "架空の読み上げ",
    phases: indexes.map((index) => ({
      index,
      name: `架空のフェーズ${String(index)}`,
      mark: String(index + 1),
      state,
      skipped,
      recapKey: `key-${String(index)}`,
    })),
    spanName: "",
    parallelLabel: "",
  }
}

const recapsOf = (seconds: Readonly<Record<string, number>>): ReadonlyMap<string, PhaseRecap> =>
  new Map(
    Object.entries(seconds).map(([key, value]) => [
      key,
      { duration: { kind: "known", milliseconds: value * 1000 }, summary: "" },
    ]),
  )

const group = (key: string, indexes?: readonly number[]): CurrentWorkStepGroup => ({
  key,
  heading:
    indexes === undefined
      ? { kind: "none" }
      : { kind: "phase", spanName: "", label: "架空", phaseIndexes: indexes },
  steps: [],
})

describe("stepsPhaseRowsOf", () => {
  it("手順の無いフェーズも含めて1行ずつ持ち、所要は今のフェーズなら「〜」付き、まだ・飛ばした・測れなければ空", () => {
    const rows = stepsPhaseRowsOf(
      [
        segment([0], "done"),
        segment([1], "done", true),
        segment([2], "done"),
        segment([3], "current"),
        segment([4], "upcoming"),
      ],
      recapsOf({ "key-0": 48, "key-1": 1, "key-3": 20 }),
      [],
    )

    expect(rows.map((row) => [row.phaseIndex, row.duration])).toEqual([
      [0, "48秒"],
      [1, ""],
      [2, ""],
      [3, "20秒〜"],
      [4, ""],
    ])
  })

  it("並列のフェーズをまたぐ群は先頭のフェーズに1回だけ、小見出しを外して付ける。どのフェーズでもない群は付けない", () => {
    const rows = stepsPhaseRowsOf([segment([1, 2], "current")], new Map(), [
      group("shared", [1, 2]),
      group("before"),
    ])

    expect(rows.map((row) => row.groups)).toEqual([
      [{ key: "shared", heading: { kind: "none" }, steps: [] }],
      [],
    ])
  })
})
