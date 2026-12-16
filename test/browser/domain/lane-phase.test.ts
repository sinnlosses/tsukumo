import { describe, expect, it } from "vitest"

import { handNameOf, lanePhaseStateOf } from "../../../src/browser/domain/lane-phase.ts"
import type { WorkflowRun } from "../../../src/shared/session/workflow-run.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"

describe("lanePhaseStateOf", () => {
  it("止めたレーンの今のフェーズは止めた形で、作業中（current）にならない", () => {
    expect(lanePhaseStateOf("stopped", "current")).toBe("stopped")
    expect(lanePhaseStateOf("stopped", "done")).toBe("done")
    expect(lanePhaseStateOf("stopped", "upcoming")).toBe("upcoming")
  })

  it("済んだレーンは全部のフェーズが済み、動いているレーンは元の状態のまま", () => {
    expect(lanePhaseStateOf("merged", "upcoming")).toBe("done")
    expect(lanePhaseStateOf("running", "current")).toBe("current")
    expect(lanePhaseStateOf("awaiting-merge", "current")).toBe("current")
  })
})

describe("handNameOf", () => {
  const runOf = (...labels: readonly (readonly [string, number])[]): WorkflowRun => ({
    taskId: checkedTaskId("wf-b"),
    ended: false,
    phases: [],
    agents: labels.map(([label, startedAt], index) => ({
      index,
      phaseTitle: "impl-1",
      state: "progress" as const,
      startedAt,
      label,
      steps: [],
      stepCount: 0,
    })),
  })

  it("同じフェーズに走るエージェントが複数いるとき、最後に始まったものの名札を言う", () => {
    expect(handNameOf(runOf(["架空の先の役", 1], ["架空の後の役", 5], ["架空の中の役", 3]))).toBe(
      "架空の後の役",
    )
  })

  it("走っているエージェントがいなければ空", () => {
    expect(handNameOf({ ...runOf(), agents: [] })).toBe("")
    expect(handNameOf({ ...runOf(["架空の役", 1]), ended: true })).toBe("")
  })
})
