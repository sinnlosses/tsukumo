import { describe, expect, it } from "vitest"

import { carryOf, holdsAwake } from "../../../../src/server/session/core/hibernation-hold.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { requestEvent, sessionInfoEvent } from "../../../fixture/session-event.ts"
import { apply } from "../../../fixture/session-state.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"
import { permissionPending } from "../../../fixture/work-strip.ts"

const COMPLETED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

const RUNNING_IN_DEFAULT = sessionInfoEvent({
  model: "claude-opus-4-1",
  permissionMode: "default",
})

describe("holdsAwake", () => {
  it("ターンが終わって何も残っていなければ休止してよい", () => {
    expect(holdsAwake(apply(requestEvent(), COMPLETED))).toBe(false)
  })

  it.each<readonly [string, readonly SessionEvent[]]>([
    ["ターンの進行中", [requestEvent()]],
    ["許可の確認の答え待ち", [requestEvent(), COMPLETED, permissionPending("toolu_ask")]],
    [
      "「一度だけ許可」の答え待ち",
      [
        requestEvent(),
        {
          kind: "permission-denied",
          denial: { toolUseId: "toolu_denied", toolName: "Bash", reason: "架空の理由" },
        },
        COMPLETED,
      ],
    ],
    [
      "バックグラウンドタスクが動いている",
      [
        requestEvent(),
        {
          kind: "background-tasks-changed",
          tasks: [{ taskId: checkedTaskId("bg-1"), kind: "shell", description: "架空の待ち" }],
        },
        COMPLETED,
      ],
    ],
    [
      "予約された再開がある",
      [requestEvent(), { kind: "scheduled-wakeups-changed", count: 1 }, COMPLETED],
    ],
  ])("%sなら休止しない", (_name, events) => {
    expect(holdsAwake(apply(...events))).toBe(true)
  })
})

describe("carryOf", () => {
  it("モデル・effort・許可モードの確定値を運ぶ", () => {
    expect(carryOf(apply(RUNNING_IN_DEFAULT, { kind: "effort-changed", effort: "xhigh" }))).toEqual(
      {
        kind: "carried",
        carry: { model: "claude-opus-4-1", effort: "xhigh", permissionMode: "default" },
      },
    )
  })

  it("切り替えを受け付けて見届ける前の許可モードは、受け付けた値を運ぶ", () => {
    const state = apply(RUNNING_IN_DEFAULT, { kind: "permission-mode-changed", mode: "plan" })

    expect(carryOf(state)).toMatchObject({ carry: { permissionMode: "plan" } })
  })

  it("init が知らない許可モードを報告していたら、引き継げないので休止しない", () => {
    const state = apply(
      sessionInfoEvent({ permissionMode: { kind: "unknown", raw: "架空のモード" } }),
    )

    expect(carryOf(state)).toEqual({ kind: "unknown-permission-mode" })
  })

  it("init の前で受け付けの印も無ければ、許可モードは運ばない", () => {
    expect(carryOf(apply())).toEqual({ kind: "carried", carry: {} })
  })
})
