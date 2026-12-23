// フェーズが移った `work_plan` から作る中間レポート（フェーズのまとめ）。
import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../../src/browser/domain/main-view/main-view-entry.ts"
import { isInterimStep } from "../../../../src/browser/domain/main-view/main-view-shape.ts"
import { mainViewTurns } from "../../../../src/browser/domain/main-view/main-view.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import type { TurnBodies } from "../../../../src/shared/session/turn-progress.ts"
import {
  laneOf,
  laneReturnedEvent,
  laneStartedEvent,
  MAIN_PARALLEL_PLAN_EVENT,
} from "../../../fixture/lane.ts"
import { reportOf, SETTLED, WRITING } from "../../../fixture/main-view-entry.ts"
import { reportEvent } from "../../../fixture/report-event.ts"
import { requestEvent } from "../../../fixture/session-event.ts"

describe("mainViewTurns（フェーズが移ったときの中間レポート）", () => {
  const fold = (events: readonly SessionEvent[]) =>
    events.reduce((current, event) => applySessionEvent(current, event, 0), INITIAL_SESSION_STATE)
  const turnOf = (events: readonly SessionEvent[], unsettled: TurnBodies, closed: boolean) =>
    mainViewTurns(mainViewEntries(fold(events)), unsettled, closed).at(-1)
  const ask = requestEvent()
  const phases = ["架空のフェーズA", "架空のフェーズB"]
  const plan = (current: number, phaseSummary = "", names = phases): SessionEvent => ({
    kind: "work-plan",
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
    phaseIds: [],
    phases: names,
    current,
    finishedInGroup: [],
    phaseSummary,
  })
  const report: SessionEvent = reportEvent({ toolUseId: "toolu_r1", conclusion: "架空の結論。" })
  const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

  it("フェーズを進めると、ターンが動いているあいだも終えたフェーズの中間レポートを出す", () => {
    const turn = turnOf([ask, plan(0), plan(1, "架空のまとめ。")], WRITING, false)
    const step = turn?.steps.at(-1)

    expect(step?.mark).toBe("interim-kept")
    expect(step?.body).toEqual({
      kind: "text",
      report: { kind: "markdown", markdown: "架空のまとめ。" },
      firstLine: "1/2 架空のフェーズA",
      task: { kind: "none" },
      finishedPhase: {
        kind: "phase",
        label: "1/2 架空のフェーズA",
        duration: { kind: "known", milliseconds: 0 },
        skipped: false,
      },
      changeSummary: { kind: "none" },
    })
  })

  it("中間レポートには終えたフェーズの所要を記録の時刻から測って載せ、測れなければ不明にする", () => {
    const foldAt = (events: readonly SessionEvent[]) =>
      events.reduce(
        (current, event, index) => applySessionEvent(current, event, index * 7000),
        INITIAL_SESSION_STATE,
      )
    const finishedPhaseOf = (events: readonly SessionEvent[]) => {
      const body = mainViewTurns(mainViewEntries(foldAt(events)), WRITING, false)
        .at(-1)
        ?.steps.at(-1)?.body
      return body?.kind === "text" ? body.finishedPhase : undefined
    }
    const three = ["架空のフェーズA", "架空のフェーズB", "架空のフェーズC"]

    expect(finishedPhaseOf([ask, plan(0), plan(1, "架空のまとめ。")])).toEqual({
      kind: "phase",
      label: "1/2 架空のフェーズA",
      duration: { kind: "known", milliseconds: 7000 },
      skipped: false,
    })
    expect(
      finishedPhaseOf([ask, plan(1, "架空のまとめ。", three), plan(2, "架空のまとめ。", three)]),
    ).toEqual({
      kind: "phase",
      label: "2/3 架空のフェーズB",
      duration: { kind: "unknown" },
      skipped: false,
    })
  })

  it("最終レポートが出るとフェーズのまとめは畳まれ、最終レポートのラベルの条件（中間レポートがある）が立つ", () => {
    const turn = turnOf(
      [ask, plan(0), plan(1, "架空のまとめ。"), plan(2), report, finished],
      SETTLED,
      true,
    )
    const [summary, final] = (turn?.steps ?? []).filter((step) => step.body.kind === "text")

    expect(summary?.mark).toBe("interim-folded")
    expect(final?.mark).toBe("final")
    expect(reportOf(final)?.startsWith("架空の結論。")).toBe(true)
    expect(turn?.hasInterimReport).toBe(true)
  })

  it("report の無いターンでも、フェーズのまとめは最終レポートにならない", () => {
    const turn = turnOf(
      [
        ask,
        plan(0),
        plan(1, "架空のまとめ。"),
        { kind: "utterance", text: "架空の答え" },
        finished,
      ],
      SETTLED,
      true,
    )

    expect(turn?.steps.filter(isInterimStep).map(reportOf)).toEqual(["架空のまとめ。"])
    expect(reportOf(turn?.steps.find((step) => step.mark === "final"))).toBe("架空の答え")
  })

  it("フェーズが戻っても、終えたフェーズのまとめが無ければ何も出ない", () => {
    const turn = turnOf([ask, plan(0), plan(1, "架空のまとめ。"), plan(0)], WRITING, false)

    expect(turn?.steps.length).toBe(1)
    expect(turn?.steps.at(-1)?.body).toEqual({
      kind: "text",
      report: { kind: "markdown", markdown: "架空のまとめ。" },
      firstLine: "1/2 架空のフェーズA",
      task: { kind: "none" },
      finishedPhase: {
        kind: "phase",
        label: "1/2 架空のフェーズA",
        duration: { kind: "known", milliseconds: 0 },
        skipped: false,
      },
      changeSummary: { kind: "none" },
    })
  })

  it("1フェーズだけのワークプランでは、中間レポートも出ない", () => {
    const single = ["架空のフェーズA"]
    const turn = turnOf(
      [ask, plan(0, "", single), plan(1, "", single), report, finished],
      SETTLED,
      true,
    )

    const shown = turn?.steps.filter((step) => step.body.kind === "text") ?? []

    expect(shown.map((step) => step.mark === "final")).toEqual([true])
    expect(turn?.hasInterimReport).toBe(false)
  })

  it("フェーズのまとめも、1つのやり取りで画面に出す記録の上限に数える", () => {
    const many = Array.from({ length: 45 }, (_, index) => `架空のフェーズ${String(index)}`)
    const turn = turnOf(
      [
        ask,
        plan(0, "", many),
        ...many.slice(1).map((_, index) => plan(index + 1, "架空のまとめ。", many)),
      ],
      SETTLED,
      true,
    )

    // 44 のフェーズの移り（まとめのみ）= 44 件のうち、上限の 40 件を残す。
    expect(turn?.droppedCount).toBe(4)
  })

  it("レーンの中間レポートは終えたフェーズにレーンの印を持ち、レーンの無い中間レポートには付かない", () => {
    const laneTurn = turnOf(
      [
        ask,
        MAIN_PARALLEL_PLAN_EVENT,
        laneStartedEvent(laneOf("T-b", "wf-b")),
        laneReturnedEvent(laneOf("T-b", "wf-b"), "impl-1", "架空のまとめ。"),
      ],
      WRITING,
      false,
    )
    const plainTurn = turnOf([ask, plan(0), plan(1, "架空のまとめ。")], WRITING, false)
    const phaseOf = (turn: typeof laneTurn) => {
      const body = turn?.steps.at(-1)?.body
      return body?.kind === "text" ? body.finishedPhase : undefined
    }

    expect(phaseOf(laneTurn)).toMatchObject({
      kind: "phase",
      lane: { taskId: "T-b", edge: "dotted" },
    })
    expect(phaseOf(plainTurn)).not.toHaveProperty("lane")
  })
})
