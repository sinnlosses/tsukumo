// 導出（`mainViewTurns`）を姿1つにつき1回だけ畳んでいること。`useSession` の
// セレクタはここを通るので、同じ姿から毎回違う配列が返ると描き直しが止まらなくなる。
//

import { describe, expect, it } from "vitest"

import { streamItemsOf } from "../../../src/browser/components/page/conversation/components/main-view/domain/stream-item-list.ts"
import { conversationStreamRows } from "../../../src/browser/domain/main-view/conversation-stream.ts"
import {
  conversationStreamRowCountOf,
  mainViewTurnsOf,
} from "../../../src/browser/stores/main-view-turn.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import type { SessionRecord } from "../../../src/shared/session/session-record.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { splitIntoTurns } from "../../../src/shared/session/turn.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import {
  detailRecord,
  reportRecord,
  requestRecord,
  speechRecord,
  toolRecord,
} from "../../fixture/session-record.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"
import { checkedToolUseId } from "../../fixture/tool-use-id.ts"
import { plan } from "../../fixture/work-strip-event.ts"

const FIXTURE_STATE: SessionState = {
  ...INITIAL_SESSION_STATE,
  records: [
    {
      kind: "request",
      turnId: 0,
      text: "架空の依頼",
      images: [],
      documents: [],
      time: { kind: "stamped", at: 0 },
    },
    { kind: "detail", markdown: "架空のレポート" },
  ],
}

describe("mainViewTurnsOf", () => {
  it("同じ姿なら、覚えておいた同じものを返す", () => {
    expect(mainViewTurnsOf(FIXTURE_STATE)).toBe(mainViewTurnsOf(FIXTURE_STATE))
  })

  // バックグラウンドの仕事を待って黙ると `turn-finished` が届いてターンが `finished` に落ちる。通知で
  // 再開したぶんは新しい依頼ではないので二度と立たず、そこから伸びる本文が「確定済み」として
  // 1文字目から出ていた（書き上げる演出が数十文字ぶんで終わり、ミニ立ち絵が本文の途中に残った）。
  it("ターンが終わった印でも、書きかけがあるあいだは締めの本文を出さない", () => {
    const writing: SessionState = {
      ...FIXTURE_STATE,
      records: [
        {
          kind: "request",
          turnId: 0,
          text: "架空の依頼",
          images: [],
          documents: [],
          time: { kind: "stamped", at: 0 },
        },
      ],
      turn: { kind: "finished", startedAt: 0, finishedAt: 100, ending: { kind: "ended" } },
      partialUtterance: "架空の書きかけ",
    }

    expect(mainViewTurnsOf(writing)[0]?.steps.at(-1)?.body).toEqual({ kind: "none" })
  })

  it("書きかけが片付けば締めの本文を出す", () => {
    expect(mainViewTurnsOf(FIXTURE_STATE)[0]?.steps.at(-1)?.body).toEqual({
      kind: "text",
      report: { kind: "markdown", markdown: "架空のレポート" },
      firstLine: "架空のレポート",
      task: { kind: "none" },
      finishedPhase: { kind: "none" },
      changeSummary: { kind: "none" },
    })
  })

  it("姿が変われば畳み直す", () => {
    const next: SessionState = {
      ...FIXTURE_STATE,
      records: [...FIXTURE_STATE.records, { kind: "detail", markdown: "架空の続き" }],
    }

    expect(mainViewTurnsOf(next)).not.toBe(mainViewTurnsOf(FIXTURE_STATE))
    expect(mainViewTurnsOf(next)[0]?.steps.length).toBe(2)
  })
})

// サブエージェントの `SendMessage` やバックグラウンドタスクの通知で、claude は同じやり取りの続きを自分で
// 始める（`turn-resumed`）。そのたびに前の SDK ターンで出た `report` まで伏せていたので、
// 通知が届くたびに中間レポートが消え、ターンが終わると同じものが出直していた。
describe("mainViewTurnsOf（claude が自分で始めた続きのターン）", () => {
  const fold = (events: readonly SessionEvent[]) =>
    events.reduce((current, event) => applySessionEvent(current, event, 0), INITIAL_SESSION_STATE)
  const ask = requestEvent()
  const report = (conclusion: string): SessionEvent =>
    reportEvent({ toolUseId: "toolu_r1", conclusion })
  const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
  const resumed: SessionEvent = { kind: "turn-resumed" }
  /** 出ている本文を、畳んだときの先頭行で並べる（`report` の本文は結論を包んだ HTML なので）。 */
  const shownBodies = (state: SessionState) =>
    (mainViewTurnsOf(state).at(-1)?.steps ?? []).flatMap((step) =>
      step.body.kind === "text" ? [step.body.firstLine] : [],
    )

  it("前の SDK ターンで出た report は、続きのターンが動いていても出したまま", () => {
    const state = fold([
      ask,
      report("架空の途中の結論。"),
      finished,
      resumed,
      { kind: "utterance", text: "架空の一言" },
    ])

    expect(state.turn.kind).toBe("running")
    expect(shownBodies(state)).toEqual(["架空の途中の結論。"])
  })

  it("続きのターンで届いた report は、そのターンが終わるまで出さない", () => {
    const running = fold([
      ask,
      report("架空の途中の結論。"),
      finished,
      resumed,
      report("架空の結論。"),
    ])

    expect(shownBodies(running)).toEqual(["架空の途中の結論。"])
    expect(shownBodies(applySessionEvent(running, finished, 0))).toEqual([
      "架空の途中の結論。",
      "架空の結論。",
    ])
  })

  // report の外の本文は、report を呼ぶまでのつなぎの独り言のことが多い（英語のこともある）。
  // バックグラウンドの委譲を待つあいだに前の SDK ターンの本文として出て、report が来ると消えていた。
  it("report の無いやり取りの本文は、続きのターンが動いているあいだ出さない", () => {
    const state = fold([ask, { kind: "utterance", text: "架空の一言" }, finished, resumed])

    expect(shownBodies(state)).toEqual([])
  })

  it("report の無いやり取りの本文は、バックグラウンドタスクが残っているあいだ出さない", () => {
    const waiting = fold([
      ask,
      { kind: "utterance", text: "架空の一言" },
      {
        kind: "background-tasks-changed",
        tasks: [{ taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" }],
      },
      finished,
    ])

    expect(waiting.turn.kind).toBe("finished")
    expect(shownBodies(waiting)).toEqual([])
    expect(
      shownBodies(applySessionEvent(waiting, { kind: "background-tasks-changed", tasks: [] }, 0)),
    ).toEqual(["架空の一言"])
  })

  it("report の無いやり取りは、ターンが止まりバックグラウンドタスクも無ければ最後の本文を出す", () => {
    const state = fold([ask, { kind: "utterance", text: "架空の答え" }, finished])

    expect(shownBodies(state)).toEqual(["架空の答え"])
  })
})

// バックグラウンドタスクを待つあいだに `turn-finished` が届くと、前の SDK ターンの `report` は本文として
// 出したまま——それは変えない（決まっていること）。変えたのは、その本文に最終レポートの札
// （`final`）を立ててよいタイミングだけ。バックグラウンドタスクが残っている・続きのターンが動いている
// あいだは、次の `report` でいま最後の本文が中間レポートへ回るかもしれないので札を立てない。
describe("mainViewTurnsOf（最終レポートの札は、やり取りが閉じてから）", () => {
  const fold = (events: readonly SessionEvent[]) =>
    events.reduce((current, event) => applySessionEvent(current, event, 0), INITIAL_SESSION_STATE)
  const ask = requestEvent()
  const report = (toolUseId: string, conclusion: string): SessionEvent =>
    reportEvent({ toolUseId, conclusion })
  const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
  const resumed: SessionEvent = { kind: "turn-resumed" }
  const finalStep = (state: SessionState) =>
    mainViewTurnsOf(state)
      .at(-1)
      ?.steps.find((step) => step.body.kind === "text" && step.mark === "final")

  it("続きのターンが動いているあいだも final を立てない", () => {
    const running = fold([
      ask,
      report("toolu_r1", "架空の途中の結論。"),
      report("toolu_r2", "架空のいまの結論。"),
      finished,
      resumed,
    ])

    expect(running.turn.kind).toBe("running")
    expect(finalStep(running)).toBeUndefined()
  })
})

// docs/architecture/display/main-view.md「一度出した本文は二度と消えない」を、続きのターンを2回以上含む現実の並びで
// 1件ずつ畳みながら確かめる。合図（turn-resumed）が届くたびに出ていたレポートが伏せられないことと、
// 続きのターンが吹き出しを空に戻さないことの両方を、途中の姿で見る。
describe("mainViewTurnsOf（続きのターンを2回以上含む並びを1件ずつ畳む）", () => {
  const request = requestEvent()
  const interimReport: SessionEvent = reportEvent({
    toolUseId: "toolu_r1",
    conclusion: "架空の中間レポート",
  })
  const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
  const resumed: SessionEvent = { kind: "turn-resumed" }
  const speechAfterFirstSignal: SessionEvent = {
    kind: "speech",
    text: "架空のいちど目の続き",
    expression: "default",
  }
  const speechAfterSecondSignal: SessionEvent = {
    kind: "speech",
    text: "架空のにど目の続き",
    expression: "default",
  }
  const finalReport: SessionEvent = reportEvent({
    toolUseId: "toolu_r2",
    conclusion: "架空の最終レポート",
  })

  // 依頼 → 中間 report → 合図（turn-resumed → speech → ターンの終わり）→ 合図（同じ形）→
  // 完了の返事（speech）→ 最終 report → ターンの終わり、という現実の並び。続きのターンを2回含む。
  const events: readonly SessionEvent[] = [
    request,
    interimReport,
    finished,
    resumed,
    speechAfterFirstSignal,
    finished,
    resumed,
    speechAfterSecondSignal,
    finalReport,
    finished,
  ]

  /** 出ている本文を、畳んだときの先頭行で並べる（`report` の本文は結論を包んだ HTML なので）。 */
  const shownBodies = (state: SessionState) =>
    (mainViewTurnsOf(state).at(-1)?.steps ?? []).flatMap((step) =>
      step.body.kind === "text" ? [step.body.firstLine] : [],
    )

  it("1件畳むごとに、出ていた report の本文が消えず、吹き出しも空に戻らない", () => {
    let state: SessionState = INITIAL_SESSION_STATE
    let sawInterimReport = false
    let sawFirstSpeech = false

    for (const event of events) {
      state = applySessionEvent(state, event, 0)

      if (shownBodies(state).includes("架空の中間レポート")) {
        sawInterimReport = true
      }
      if (sawInterimReport) {
        expect(shownBodies(state)).toContain("架空の中間レポート")
      }

      if (state.speeches.some((speech) => speech.text === "架空のいちど目の続き")) {
        sawFirstSpeech = true
      }
      if (sawFirstSpeech) {
        expect(state.speeches.length).toBeGreaterThan(0)
      }
    }

    // 畳み終えたところで、中間・最終の両方のレポートが出ていて、吹き出しは2回ぶんとも残る。
    expect(shownBodies(state)).toEqual(["架空の中間レポート", "架空の最終レポート"])
    expect(state.speeches.map((speech) => speech.text)).toEqual([
      "架空のいちど目の続き",
      "架空のにど目の続き",
    ])
  })
})

describe("mainViewTurnsOf（変わらないターンとステップの参照）", () => {
  const fold = (events: readonly SessionEvent[]) =>
    events.reduce((current, event) => applySessionEvent(current, event, 0), INITIAL_SESSION_STATE)
  const ask = requestEvent()
  const report: SessionEvent = reportEvent({ toolUseId: "toolu_r1" })
  const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
  const reported = fold([ask, report, finished])

  it("出ているレポートに関わらない記録を1件足しても、前と同じものを返す", () => {
    const before = mainViewTurnsOf(reported)
    const after = mainViewTurnsOf(
      applySessionEvent(
        reported,
        { kind: "speech", text: "架空のセリフ", expression: "default" },
        0,
      ),
    )

    expect(after).toBe(before)
  })

  it("記録を1件足したターンだけを作り直し、前のターンは同じものを返す", () => {
    const asked = applySessionEvent(reported, ask, 0)
    const before = mainViewTurnsOf(asked)
    const after = mainViewTurnsOf(
      applySessionEvent(
        asked,
        {
          kind: "tool-started",
          toolUseId: checkedToolUseId("toolu_t1"),
          name: "Read",
          input: { file_path: "/tmp/dummy.ts" },
          parentToolUseId: undefined,
        },
        0,
      ),
    )

    expect(after[0]).toBe(before[0])
    expect(after[0]?.steps[0]).toBe(before[0]?.steps[0])
    expect(after[1]).not.toBe(before[1])
  })
})

describe("mainViewTurnsOf（ステップの出どころの位置）", () => {
  const exchange: readonly SessionEvent[] = [
    requestEvent(),
    { kind: "utterance", text: "架空の了解" },
    { kind: "utterance", text: "架空の締め" },
    { kind: "turn-finished", outcome: { kind: "completed" } },
  ]
  const foldOnto = (state: SessionState, events: readonly SessionEvent[]) =>
    events.reduce((current, event) => applySessionEvent(current, event, 0), state)
  const originsOf = (state: SessionState) =>
    mainViewTurnsOf(state).map((turn) => turn.steps.map((step) => step.origin))

  it("集計期間から古いやり取りが落ちても、出どころはやり取りごとに先頭から数えた位置", () => {
    const full = foldOnto(INITIAL_SESSION_STATE, Array.from({ length: 20 }, () => exchange).flat())
    mainViewTurnsOf(full)
    const next = foldOnto(full, exchange)

    expect(mainViewTurnsOf(next)).toHaveLength(20)
    expect(originsOf(next)).toEqual(
      Array.from({ length: 20 }, () => [
        { kind: "detail", position: 0 },
        { kind: "detail", position: 1 },
      ]),
    )
  })
})

// 会話の切り替え・再接続では、姿の全体が JSON で届いて記録の参照が全部替わる。
// 直前に畳んだ結果の参照を引き継いでも、フェーズのまとめは記録の位置から外れない。
describe("mainViewTurnsOf（姿の全体を受け取り直したとき）", () => {
  const foldOnto = (state: SessionState, events: readonly SessionEvent[]) =>
    events.reduce((current, event) => applySessionEvent(current, event, 0), state)
  const work = (name: string): readonly SessionEvent[] => [
    requestEvent(),
    plan(0),
    plan(1, `${name}のまとめ1`),
    plan(2, `${name}のまとめ2`),
  ]
  const closing: readonly SessionEvent[] = [
    reportEvent(),
    { kind: "turn-finished", outcome: { kind: "completed" } },
  ]
  const received = (state: SessionState): SessionState => structuredClone(state)
  const itemKindsOf = (state: SessionState) => {
    const turns = mainViewTurnsOf(state)
    return splitIntoTurns(state.records).map((segment, index) => {
      const turn = turns[index]
      return turn === undefined
        ? []
        : streamItemsOf(conversationStreamRows(segment), turn).map((item) => item.kind)
    })
  }

  it("作業中に受け取り直しても、完了すれば中間レポートは作業の経過に畳まれる", () => {
    const working = foldOnto(INITIAL_SESSION_STATE, work("架空の会話"))
    mainViewTurnsOf(working)
    const again = received(working)
    mainViewTurnsOf(again)

    expect(itemKindsOf(foldOnto(again, closing))).toEqual([["post", "fold", "body"]])
  })

  it("完了したあとに受け取り直しても、中間レポートは作業の経過に畳まれたまま", () => {
    const finished = foldOnto(INITIAL_SESSION_STATE, [...work("架空の会話"), ...closing])
    mainViewTurnsOf(finished)

    expect(itemKindsOf(received(finished))).toEqual([["post", "fold", "body"]])
  })

  it("番号の同じやり取りを持つ別の会話へ切り替えても、中間レポートは作業の経過に畳まれる", () => {
    mainViewTurnsOf(foldOnto(INITIAL_SESSION_STATE, [...work("架空の会話"), ...closing]))
    const other = foldOnto(INITIAL_SESSION_STATE, [...work("別の架空の会話"), ...closing])

    expect(itemKindsOf(received(other))).toEqual([["post", "fold", "body"]])
  })
})

// 閉じたやり取りは、記録の参照が全部前と同じなら畳み直さない。結果は同じ記録から一度に畳んだものと等しくなければならない。
describe("mainViewTurnsOf（閉じたやり取りを使い回す）", () => {
  const ROUNDS = 4
  const roundOf = (turnId: number): SessionRecord[] => [
    requestRecord({ turnId, text: `架空の依頼${String(turnId)}` }),
    speechRecord({ text: `架空のセリフ${String(turnId)}` }),
    toolRecord({ toolUseId: `toolu_${String(turnId)}`, name: "Read", input: {} }),
    detailRecord(`架空の本文${String(turnId)}`),
    reportRecord(`架空の結論${String(turnId)}`),
  ]
  const stateOf = (records: readonly SessionRecord[]): SessionState => ({
    ...INITIAL_SESSION_STATE,
    records,
  })
  /** 記録を作り直し（参照を全部変え）て一度に畳んだ結果。 */
  const freshTurnsOf = (records: readonly SessionRecord[]) =>
    mainViewTurnsOf(stateOf(structuredClone(records)))
  const rowCountsOf = (records: readonly SessionRecord[]) =>
    Array.from({ length: ROUNDS }, (_, id) => conversationStreamRowCountOf(stateOf(records), id))

  it("記録を1件ずつ足しながら畳んだ結果が、一度に畳んだ結果と等しい", () => {
    const all = Array.from({ length: ROUNDS }, (_, id) => roundOf(id)).flat()
    for (let length = 1; length <= all.length; length += 1) {
      const records = all.slice(0, length)
      expect(mainViewTurnsOf(stateOf(records))).toEqual(freshTurnsOf(records))
    }
  })

  it("閉じたやり取りの記録が差し替わったら、そのやり取りだけ畳み直す", () => {
    const records = Array.from({ length: ROUNDS }, (_, id) => roundOf(id)).flat()
    const before = mainViewTurnsOf(stateOf(records))
    const swapped = records.map((record) =>
      record.kind === "report" && record.conclusion === "架空の結論1"
        ? { ...record, conclusion: "架空の差し替えた結論" }
        : record,
    )

    const after = mainViewTurnsOf(stateOf(swapped))

    expect(after).toEqual(freshTurnsOf(swapped))
    expect(after[0]).toBe(before[0])
    expect(after[1]).not.toEqual(before[1])
    expect(after[2]).toBe(before[2])
  })

  it("バックグラウンドの完了の知らせで閉じたやり取りのツールの記録が差し替わっても、畳みも流れの行の数も等しい", () => {
    const records = Array.from({ length: ROUNDS }, (_, id) => roundOf(id)).flat()
    mainViewTurnsOf(stateOf(records))
    rowCountsOf(records)
    const swapped = records.map((record) =>
      record.kind === "tool" && record.toolUseId === "toolu_1"
        ? {
            ...record,
            backgroundEnd: { kind: "notified", at: { kind: "stamped", at: 5 } } as const,
          }
        : record,
    )

    expect(mainViewTurnsOf(stateOf(swapped))).toEqual(freshTurnsOf(swapped))
    expect(rowCountsOf(swapped)).toEqual(rowCountsOf(structuredClone(swapped)))
  })
})
