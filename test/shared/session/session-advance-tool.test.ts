import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../src/browser/domain/main-view/main-view-entry.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import { MAX_TOOL_TEXT_LENGTH } from "../../../src/shared/session/session-record.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { apply } from "../../fixture/session-state.ts"
import { checkedToolUseId } from "../../fixture/tool-use-id.ts"

const TOOL_USE_ID = checkedToolUseId("toolu_1")

function toolStarted(name: string, input: Record<string, unknown> = {}): SessionEvent {
  return { kind: "tool-started", toolUseId: TOOL_USE_ID, name, input, parentToolUseId: undefined }
}

function toolFinished(content: string, isError: boolean): SessionEvent {
  return { kind: "tool-finished", toolUseId: TOOL_USE_ID, content, isError }
}

describe("applySessionEvent", () => {
  it("結果が届くまでのツールの記録は running", () => {
    const view = apply(toolStarted("Read"))

    expect(view.records).toEqual([
      {
        kind: "tool",
        toolUseId: TOOL_USE_ID,
        name: "Read",
        input: {},
        nested: false,
        startedAt: { kind: "stamped", at: 0 },
        status: { kind: "running" },
        backgroundEnd: { kind: "foreground" },
      },
    ])
  })

  it("ツールの結果を、対応する tool_use の記録に合わせる（mainViewEntries は toolUseId 等を落として渡す）", () => {
    const view = apply(toolStarted("Read", { path: "/tmp/a" }), toolFinished("ダミーの結果", true))
    const status = {
      kind: "finished",
      finishedAt: { kind: "stamped", at: 0 },
      result: { kind: "failed", output: { head: "ダミーの結果", omittedLength: 0 } },
    }

    // ツールの記録そのものは `toolUseId` / `nested` を持つ（サイドバー用途と
    // 突き合わせ用。docs/architecture/display.md「表示」）。
    expect(view.records).toEqual([
      {
        kind: "tool",
        toolUseId: TOOL_USE_ID,
        name: "Read",
        input: { path: "/tmp/a" },
        nested: false,
        startedAt: { kind: "stamped", at: 0 },
        status,
        backgroundEnd: { kind: "foreground" },
      },
    ])
    // メインビューへ渡す tool の記録が持つのは名前・入力・結果だけ（描くかどうかは
    // `Turn` の仕事で、いまはツールを描かない）。
    expect(mainViewEntries(view)).toEqual([
      { kind: "tool", name: "Read", input: { path: "/tmp/a" }, status },
    ])
  })

  it("上限を超える失敗の結果は、先頭の上限ぶんと落とした字数だけを記録に入れる", () => {
    const view = apply(
      toolStarted("Bash"),
      toolFinished("架".repeat(MAX_TOOL_TEXT_LENGTH + 5), true),
    )

    expect(view.records[0]).toMatchObject({
      status: {
        result: {
          kind: "failed",
          output: { head: "架".repeat(MAX_TOOL_TEXT_LENGTH), omittedLength: 5 },
        },
      },
    })
  })

  it("配る前に切った写しから畳んだ失敗の記録は、全文から畳んだ記録と等しい", () => {
    const full = toolFinished("架".repeat(20_000), true)
    const delivered = { ...full, content: "架".repeat(MAX_TOOL_TEXT_LENGTH), omittedLength: 12_000 }

    expect(apply(toolStarted("Bash"), delivered).records).toEqual(
      apply(toolStarted("Bash"), full).records,
    )
  })

  it("成功した結果は本文を記録に入れず、lastToolFailureAt も変えない", () => {
    const view = apply(
      toolStarted("Read"),
      toolFinished("架".repeat(MAX_TOOL_TEXT_LENGTH + 5), false),
    )

    expect(view.records[0]).toMatchObject({ status: { result: { kind: "succeeded" } } })
    expect(view.lastToolFailureAt).toBeUndefined()
  })

  it("対応する tool_use が無い結果は、失敗でも記録に足さず lastToolFailureAt も打たない", () => {
    const view = apply({
      kind: "tool-finished",
      toolUseId: checkedToolUseId("toolu_unknown"),
      content: "ダミーの結果",
      isError: true,
    })

    expect(mainViewEntries(view)).toEqual([])
    expect(view.lastToolFailureAt).toBeUndefined()
  })

  it("tool-finished が isError:true のとき lastToolFailureAt にその時刻を打つ（立ち絵の「失敗でびくっ」の材料）", () => {
    expect(INITIAL_SESSION_STATE.lastToolFailureAt).toBeUndefined()

    const started = applySessionEvent(INITIAL_SESSION_STATE, toolStarted("Read"), 100)
    const failed = applySessionEvent(started, toolFinished("失敗した", true), 400)

    expect(failed.lastToolFailureAt).toBe(400)
  })
})

describe("applySessionEvent（予約された再開の数）", () => {
  const PARENT_TOOL_USE_ID = checkedToolUseId("toolu_agent")
  const wakeupsChanged = (count: number): SessionEvent => ({
    kind: "scheduled-wakeups-changed",
    count,
  })
  const nestedStarted = (name: string): SessionEvent => ({
    kind: "tool-started",
    toolUseId: TOOL_USE_ID,
    name,
    input: {},
    parentToolUseId: PARENT_TOOL_USE_ID,
  })

  it.each([
    { name: "メインの CronCreate は 1 足す", event: toolStarted("CronCreate"), expected: 3 },
    {
      name: "メインの ScheduleWakeup は 1 足す",
      event: toolStarted("ScheduleWakeup"),
      expected: 3,
    },
    {
      name: "サブエージェントの CronCreate は足さない",
      event: nestedStarted("CronCreate"),
      expected: 2,
    },
    {
      name: "サブエージェントの ScheduleWakeup は足さない",
      event: nestedStarted("ScheduleWakeup"),
      expected: 2,
    },
    { name: "メインの CronDelete は減らさない", event: toolStarted("CronDelete"), expected: 2 },
  ])("$name", ({ event, expected }) => {
    expect(apply(wakeupsChanged(2), event).scheduledWakeups).toBe(expected)
  })

  it("Stop の件数は仮に足した数を置き換え、session-ended で 0 に戻り、次の件数で戻る", () => {
    const counted = apply(toolStarted("CronCreate"), toolStarted("ScheduleWakeup"))
    expect(counted.scheduledWakeups).toBe(2)

    const replaced = applySessionEvent(counted, wakeupsChanged(1), 0)
    expect(replaced.scheduledWakeups).toBe(1)

    const ended = applySessionEvent(replaced, { kind: "session-ended", reason: "架空の終わり" }, 0)
    expect(ended.scheduledWakeups).toBe(0)

    expect(applySessionEvent(ended, wakeupsChanged(4), 0).scheduledWakeups).toBe(4)
  })
})
