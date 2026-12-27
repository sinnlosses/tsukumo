import { describe, expect, it } from "vitest"

import { useTaskIntake } from "../../../src/browser/stores/task-intake.ts"
import type {
  TaskIntakeProgress,
  TaskIntakeRequest,
  TaskIntakeState,
} from "../../../src/shared/task-intake/task-intake.ts"
import { checkedTaskIntakeRequestId } from "../../fixture/task-intake.ts"

function request(id: string, progress: TaskIntakeProgress): TaskIntakeRequest {
  return {
    id: checkedTaskIntakeRequestId(id),
    text: `架空の依頼 ${id}`,
    workplace: { home: "/架空の本体", homeName: "架空" },
    progress,
  }
}

function intake(startedAt: number, requests: readonly TaskIntakeRequest[]): TaskIntakeState {
  return { startedAt, workplaces: [], requests }
}

const WORKING = request("架空-1", { kind: "working" })
const FAILED = request("架空-2", { kind: "failed", reason: "refused" })

describe("useTaskIntake", () => {
  it("受付キューが作り直されたら、直前の依頼を失われた分として残し、番号で消せる", () => {
    const { receive, dismissLost } = useTaskIntake.getState()

    receive(intake(1, [WORKING, FAILED]))
    receive(intake(2, []))
    receive(intake(2, []))

    expect(useTaskIntake.getState().lost).toEqual([WORKING, FAILED])

    dismissLost(WORKING.id)
    expect(useTaskIntake.getState().lost).toEqual([FAILED])
  })

  it("同じ受付キューから依頼が消えたのは、登録か破棄なので残さない", () => {
    const { receive } = useTaskIntake.getState()

    receive(intake(1, [WORKING]))
    receive(intake(1, []))

    expect(useTaskIntake.getState().lost).toEqual([])
  })
})
