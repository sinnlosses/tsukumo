import { describe, expect, it } from "vitest"

import { workflowMainStepsOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/workflow-main-step.ts"
import type { TurnStep } from "../../../../../../../../src/shared/session/turn-step.ts"

function step(id: string, startedAt: number, nested = false, phaseIndex?: number): TurnStep {
  return {
    toolUseId: id,
    name: "Bash",
    input: {},
    nested,
    startedAt: { kind: "stamped", at: startedAt },
    status: { kind: "done", finishedAt: { kind: "stamped", at: startedAt + 1 } },
    backgroundEnd: { kind: "foreground" },
    phase:
      phaseIndex === undefined
        ? { kind: "none" }
        : {
            kind: "phase",
            indexes: [phaseIndex],
            count: 5,
            name: "フェーズ",
            range: { kind: "range", first: 1, count: 3 },
          },
  }
}

describe("workflowMainStepsOf", () => {
  it("始まったフェーズがどれも渡した位置に入るメインの手順だけを古い順に返す", () => {
    const steps = [
      step("before", 0),
      step("claim", 1, false, 0),
      step("inner", 2, true, 0),
      step("plan", 3, false, 1),
      step("impl", 4, false, 2),
    ]

    expect(workflowMainStepsOf(steps, [0, 1]).map((each) => each.toolUseId)).toEqual([
      "claim",
      "plan",
    ])
    expect(workflowMainStepsOf(steps, [4])).toEqual([])
  })
})
