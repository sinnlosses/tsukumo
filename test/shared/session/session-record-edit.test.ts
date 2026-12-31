import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../src/browser/domain/main-view/main-view-entry.ts"
import { mainViewTurns } from "../../../src/browser/domain/main-view/main-view.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import { workPlanRecords } from "../../../src/shared/session/session-record-edit.ts"
import {
  MAX_SESSION_STATE_TURNS,
  type SessionRecord,
} from "../../../src/shared/session/session-record.ts"
import { currentWorkPlan, nextWorkPlan } from "../../../src/shared/session/work-plan-fold.ts"
import type { LatestWorkPlan } from "../../../src/shared/session/work-plan.ts"
import { longSessionSteps, suffixesOf } from "../../fixture/long-session.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { apply } from "../../fixture/session-state.ts"

/** メインビューに出すやり取りの数（仕事の記録の集計期間と同じ）。 */
const MAX_MAIN_VIEW_TURNS = MAX_SESSION_STATE_TURNS.work

describe("applySessionEvent", () => {
  it("記録はターン数の集計期間（直近20ターン）だけを残し、古いターンは落とす", () => {
    const events: SessionEvent[] = []
    for (let turn = 0; turn < 25; turn += 1) {
      events.push(requestEvent(`依頼${String(turn)}`))
      events.push({ kind: "utterance", text: `レポート${String(turn)}` })
    }

    const view = apply(...events)
    const requestTexts = mainViewEntries(view)
      .filter((entry) => entry.kind === "request")
      .map((entry) => entry.text)

    expect(requestTexts).toHaveLength(20)
    expect(requestTexts[0]).toBe("依頼5")
    expect(requestTexts.at(-1)).toBe("依頼24")
  })

  it("雑談モードでは集計期間が100ターンに広がる（仕事の20ターンより後ろまで残る）", () => {
    const events: SessionEvent[] = [{ kind: "chat-mode-changed", chat: true }]
    for (let turn = 0; turn < 105; turn += 1) {
      events.push(requestEvent(`依頼${String(turn)}`))
      events.push({ kind: "utterance", text: `雑談${String(turn)}` })
    }

    const view = apply(...events)
    const requestTexts = mainViewEntries(view)
      .filter((entry) => entry.kind === "request")
      .map((entry) => entry.text)

    expect(requestTexts).toHaveLength(100)
    expect(requestTexts[0]).toBe("依頼5")
    expect(requestTexts.at(-1)).toBe("依頼104")
  })

  it("集計期間がいっぱいになっても、ターンの通し番号は止まらずに増え続ける", () => {
    // 番号を位置で決めていたころは、集計期間（20ターン）を超えるといちばん新しいターンの番号が
    // 19 で止まり、描く側が `key` に使っているせいで部品が作り直されず、書き上げる演出が
    // 二度と起動しなかった（`useReportReveal`）。
    const events: SessionEvent[] = []
    for (let turn = 0; turn < 25; turn += 1) {
      events.push(requestEvent(`依頼${String(turn)}`))
      events.push({ kind: "utterance", text: `本文${String(turn)}` })
      events.push({ kind: "turn-finished", outcome: { kind: "completed" } })
    }

    const view = apply(...events)
    const turns = mainViewTurns(mainViewEntries(view), { report: false, utterance: false }, true)

    expect(turns.at(-1)?.id).toBe(24)
    expect(turns.map((turn) => turn.id)).toEqual(
      Array.from({ length: MAX_MAIN_VIEW_TURNS }, (_, index) => 25 - MAX_MAIN_VIEW_TURNS + index),
    )
  })

  it("圧縮の区切り（compact-boundary）を挟んでも、集計期間の数え方（request の数）は変わらない", () => {
    const events: SessionEvent[] = []
    for (let turn = 0; turn < 25; turn += 1) {
      events.push(requestEvent(`依頼${String(turn)}`))
      if (turn === 10) {
        events.push({ kind: "compact-boundary" })
      }
    }

    const view = apply(...events)
    const requestTexts = view.records
      .filter((record) => record.kind === "request")
      .map((record) => record.text)

    expect(requestTexts).toHaveLength(20)
    expect(requestTexts[0]).toBe("依頼5")
    expect(requestTexts.at(-1)).toBe("依頼24")
  })
})

describe("applySessionEvent（外したターンの数）", () => {
  function requests(count: number): SessionEvent[] {
    return Array.from({ length: count }, (_, turn) => requestEvent(`依頼${String(turn)}`))
  }

  it("依頼が集計期間を超えた数だけ、外したターンの数が増える", () => {
    const view = apply(...requests(21))

    expect(view.droppedTurnCount).toBe(1)
    expect(view.records.filter((record) => record.kind === "request")).toHaveLength(20)
    expect(apply(...requests(23)).droppedTurnCount).toBe(3)
  })

  it("集計期間を超えなければ外したターンの数は 0 のまま", () => {
    expect(apply(...requests(20)).droppedTurnCount).toBe(0)
  })

  it("依頼より前の記録を落としても、外したターンには数えない", () => {
    const view = apply({ kind: "utterance", text: "依頼より前の本文" }, ...requests(21))

    expect(view.droppedTurnCount).toBe(1)
  })

  it("/clear（conversation-cleared）で 0 に戻り、そこから数え直す", () => {
    const cleared = apply(...requests(22), { kind: "conversation-cleared" })

    expect(cleared.droppedTurnCount).toBe(0)
    expect(
      requests(21).reduce((state, event) => applySessionEvent(state, event, 0), cleared)
        .droppedTurnCount,
    ).toBe(1)
  })

  it("雑談では集計期間の 100 を超えてから数える", () => {
    const chat: SessionEvent = { kind: "chat-mode-changed", chat: true }

    expect(apply(chat, ...requests(100)).droppedTurnCount).toBe(0)
    expect(apply(chat, ...requests(101)).droppedTurnCount).toBe(1)
  })

  it("最初の依頼の文は、集計期間から外れても残る", () => {
    const chat: SessionEvent = { kind: "chat-mode-changed", chat: true }

    expect(apply(...requests(20)).firstRequestText).toBe("依頼0")
    expect(apply(...requests(21)).firstRequestText).toBe("依頼0")
    expect(apply(chat, ...requests(101)).firstRequestText).toBe("依頼0")
  })

  it("/clear のあとは、次の依頼が最初の依頼になる", () => {
    const cleared = apply(...requests(22), { kind: "conversation-cleared" })

    expect(cleared.firstRequestText).toBeUndefined()
    expect(applySessionEvent(cleared, requestEvent("次の依頼"), 0).firstRequestText).toBe(
      "次の依頼",
    )
  })
})

describe("applySessionEvent（変更のラベル）", () => {
  const REQUEST = requestEvent()
  const COUNTED: SessionEvent = {
    kind: "report-change-summary",
    toolUseId: "toolu_r1",
    changed: [{ path: "src/a.ts", change: "added" }],
    files: 2,
    added: 10,
    removed: 4,
    mixed: true,
  }

  it("report の記録は札が none で登録され、同じ toolUseId の report-change-summary で数に差し替わる", () => {
    const reported = apply(REQUEST, reportEvent({ toolUseId: "toolu_r1" }))
    expect(reported.records.at(-1)).toMatchObject({ changeSummary: { kind: "none" } })

    expect(
      apply(REQUEST, reportEvent({ toolUseId: "toolu_r1" }), COUNTED).records.at(-1),
    ).toMatchObject({
      kind: "report",
      changeSummary: {
        kind: "counted",
        changed: [{ path: "src/a.ts", change: "added" }],
        files: 2,
        added: 10,
        removed: 4,
        mixed: true,
      },
    })
  })

  it("知らない toolUseId の report-change-summary では姿を変えない", () => {
    const reported = apply(REQUEST, reportEvent({ toolUseId: "toolu_other" }))

    expect(applySessionEvent(reported, COUNTED, 0)).toBe(reported)
  })
})

describe("今のワークプラン（伸び・落ち・差し替わる記録）", () => {
  const workPlanFoldedFromStart = (records: readonly SessionRecord[]): LatestWorkPlan =>
    records.reduce<LatestWorkPlan>(
      (plan, record) =>
        record.kind === "request" || record.kind === "work-plan"
          ? nextWorkPlan(plan, record)
          : plan,
      { kind: "none" },
    )

  it("記録を1件ずつ畳むたびに、先頭の違う並びでも、今のワークプランは記録を先頭から畳んだものと等しい", () => {
    for (const { after } of longSessionSteps()) {
      for (const records of suffixesOf(after)) {
        expect(currentWorkPlan(records)).toEqual(workPlanFoldedFromStart(records))
      }
    }
  })

  it("委譲の返却・写し・report で登録するワークプランの記録は、同じ中身の写しの並びから登録するものと等しい", () => {
    for (const { before, event, at } of longSessionSteps()) {
      if (
        event.kind === "delegate-returned" ||
        event.kind === "report" ||
        event.kind === "workflow-progress"
      ) {
        expect(workPlanRecords(before, event, at)).toEqual(
          workPlanRecords(structuredClone(before), event, at),
        )
      }
    }
  })
})
