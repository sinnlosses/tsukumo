import { describe, expect, it } from "vitest"

import { isolatedLaunchOf } from "../../../../src/server/work-plan/core/lane-launch.ts"

/** `tw plan-phases` の JSON に似せた架空の並び。範囲は実装と受け入れ。 */
const WORK_PLAN_ARG = {
  phases: [
    { id: "plan", name: "架空の計画" },
    { id: "impl-1", name: "架空の実装" },
    { id: "accept", name: "架空の受け入れ" },
    { id: "ship", name: "架空の送り出し" },
  ],
  current: 1,
  delegatedRange: { first: 1, count: 2 },
}

const launchInput = (args: object) => ({ script: "架空のスクリプト", args })

describe("isolatedLaunchOf", () => {
  it("isolated の起動から、タスクの ID と work_plan と同じ検査を通した並びを読む", () => {
    expect(
      isolatedLaunchOf(launchInput({ isolated: true, taskId: "T-a", workPlan: WORK_PLAN_ARG })),
    ).toMatchObject({
      taskId: "T-a",
      plan: {
        phaseIds: ["plan", "impl-1", "accept", "ship"],
        current: 1,
        delegatedRange: { kind: "range", first: 1, count: 2 },
      },
    })
  })

  it.each([
    ["isolated でない起動", { taskId: "T-a", workPlan: WORK_PLAN_ARG }],
    ["タスクの ID が空", { isolated: true, taskId: "", workPlan: WORK_PLAN_ARG }],
    [
      "並びが work_plan の検査を通らない",
      { isolated: true, taskId: "T-a", workPlan: { phases: [] } },
    ],
    ["並びが無い", { isolated: true, taskId: "T-a" }],
  ])("%s は読まない", (_name, args) => {
    expect(isolatedLaunchOf(launchInput(args))).toBeUndefined()
  })
})
