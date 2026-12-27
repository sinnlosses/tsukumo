import { describe, expect, it } from "vitest"

import { answersAsideOf } from "../../../src/shared/session/aside-turn.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { apply } from "../../fixture/session-state.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"
import { checkedToolUseId } from "../../fixture/tool-use-id.ts"

const ASIDE = {
  kind: "aside",
  text: "架空の補足",
  images: [],
  documents: [],
} as const satisfies SessionEvent

const TURN_FINISHED = {
  kind: "turn-finished",
  outcome: { kind: "completed" },
} as const satisfies SessionEvent

function speechEvent(text: string) {
  return { kind: "speech", text, expression: "default" } as const satisfies SessionEvent
}

function speechMarks(state: SessionState): readonly (readonly [string, boolean])[] {
  return state.records.flatMap((record) =>
    record.kind === "speech" ? [[record.text, record.answersAside] as const] : [],
  )
}

describe("applySessionEvent", () => {
  it("turn-started はターンを始めるが、記録を1件も登録しない（話しかけてもらった一言を残さない）", () => {
    const spoken = apply(requestEvent("ダミーの依頼"), {
      kind: "speech",
      text: "いくよ！",
      expression: "proud",
    })

    const started = applySessionEvent(spoken, { kind: "turn-started" }, 700)

    // 記録は前のターンのまま（送った文面はどこにも入らないので、雑談のログにも
    // メインビューにも出ようが無い。docs/architecture/screen-design.md「雑談モードの画面」）。
    expect(started.records).toEqual(spoken.records)
    // ターンの始まりとしての効き目は `request` と同じ。
    expect(started.turn).toEqual({ kind: "running", startedAt: 700 })
    expect(started.speeches).toEqual([])
    expect(started.speechExpression).toBe("default")
    expect(started.speechCalledInTurn).toBe(false)
  })

  it("request で起点を打ち、turn-finished で終わった時刻が止まる（入力欄の経過時間表示に使う）", () => {
    expect(INITIAL_SESSION_STATE.turn).toEqual({ kind: "idle" })

    const started = applySessionEvent(INITIAL_SESSION_STATE, requestEvent("ダミーの依頼"), 100)
    expect(started.turn).toEqual({ kind: "running", startedAt: 100 })

    const finished = applySessionEvent(
      started,
      { kind: "turn-finished", outcome: { kind: "completed" } },
      300,
    )
    expect(finished.turn).toEqual({
      kind: "finished",
      startedAt: 100,
      finishedAt: 300,
      ending: { kind: "ended" },
    })

    // 次の依頼で0から数え直す（`running` に戻るので、終わった時刻はもう持たない）。
    const restarted = applySessionEvent(finished, requestEvent("次の依頼"), 400)
    expect(restarted.turn).toEqual({ kind: "running", startedAt: 400 })
  })

  it("turn-resumed は始まった時刻を付け直さない（バックグラウンドタスクを挟んだ続きのターンでも、入力欄の経過時間が依頼を送った時刻から数え続ける）", () => {
    const started = applySessionEvent(
      INITIAL_SESSION_STATE,
      requestEvent("バックグラウンドへ委譲する依頼"),
      100,
    )
    expect(started.turn).toEqual({ kind: "running", startedAt: 100 })

    // メインがバックグラウンドタスクへ委譲してターンを終えても、バックグラウンドタスクは残ったまま
    // （`turn-finished` は `backgroundTasks` を空にしない）。
    const delegated = applySessionEvent(
      started,
      {
        kind: "background-tasks-changed",
        tasks: [{ taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" }],
      },
      150,
    )
    const finished = applySessionEvent(
      delegated,
      { kind: "turn-finished", outcome: { kind: "completed" } },
      300,
    )
    expect(finished.turn).toEqual({
      kind: "finished",
      startedAt: 100,
      finishedAt: 300,
      ending: { kind: "ended" },
    })
    expect(finished.backgroundTasks).toEqual([
      { taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" },
    ])

    // バックグラウンドタスクが終わり、claude が自分で始めた続きのターン（`turn-resumed`）が届く。
    // 起点はここで付け直さず、最初の依頼を送った時刻（100）のまま。
    const clearedBackground = applySessionEvent(
      finished,
      { kind: "background-tasks-changed", tasks: [] },
      950,
    )
    const resumed = applySessionEvent(clearedBackground, { kind: "turn-resumed" }, 1_000)
    expect(resumed.turn).toEqual({ kind: "running", startedAt: 100 })

    // その続きのターンが終わったときの所要時間も、最初の依頼からの時間になる。
    const finishedAgain = applySessionEvent(
      resumed,
      { kind: "turn-finished", outcome: { kind: "completed" } },
      1_500,
    )
    expect(finishedAgain.turn).toEqual({
      kind: "finished",
      startedAt: 100,
      finishedAt: 1_500,
      ending: { kind: "ended" },
    })
  })

  it("aside はターンの通し番号も始まった時刻も進めず、吹き出しを残して答えを後ろに足し、そのターンのセリフに答えの印を付ける", () => {
    const delegated = [
      [requestEvent(), 100],
      [{ kind: "speech", text: "架空の着手のセリフ", expression: "default" }, 150],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, 300],
    ] as const satisfies readonly (readonly [SessionEvent, number])[]
    const finished = delegated.reduce(
      (state, [event, at]) => applySessionEvent(state, event, at),
      INITIAL_SESSION_STATE,
    )
    const aside = applySessionEvent(
      finished,
      { kind: "aside", text: "架空の問い", images: [], documents: [] },
      500,
    )

    expect(aside.nextTurnId).toBe(finished.nextTurnId)
    expect(aside.turn).toEqual({ kind: "running", startedAt: 100 })
    expect(aside.speeches).toEqual(finished.speeches)
    expect(aside.speeches).toHaveLength(1)
    expect(aside.speechCalledInTurn).toBe(false)
    expect(answersAsideOf(aside.asideTurn)).toBe(true)
    expect(aside.records.at(-1)).toEqual({
      kind: "aside",
      text: "架空の問い",
      images: [],
      documents: [],
      time: { kind: "stamped", at: 500 },
    })

    const answered = applySessionEvent(
      aside,
      { kind: "speech", text: "架空の答え", expression: "default" },
      600,
    )
    expect(answered.speeches.map((speech) => speech.text)).toEqual([
      "架空の着手のセリフ",
      "架空の答え",
    ])
    const resumed = [
      { kind: "turn-finished", outcome: { kind: "completed" } },
      { kind: "turn-resumed" },
      { kind: "speech", text: "架空の続きのセリフ", expression: "default" },
    ] as const satisfies readonly SessionEvent[]
    const after = resumed.reduce((state, event) => applySessionEvent(state, event, 700), answered)

    expect(speechMarks(after)).toEqual([
      ["架空の着手のセリフ", false],
      ["架空の答え", true],
      ["架空の続きのセリフ", false],
    ])
  })

  describe("走っているターンの最中に届いた aside", () => {
    const REPORT_CALL = checkedToolUseId("toolu_report")

    it("記録を足すだけで、SDK ターンの持ち物・書きかけの本文・吹き出しには触れない", () => {
      const working = apply(
        requestEvent("架空の依頼"),
        speechEvent("架空の着手のセリフ"),
        { kind: "utterance", text: "架空の本文" },
        { kind: "report-drafting", toolUseId: REPORT_CALL },
        { kind: "partial-utterance", text: "架空の書きかけ" },
      )

      const asided = applySessionEvent(working, ASIDE, 500)

      expect(asided.sdkTurn).toEqual(working.sdkTurn)
      expect(asided.partialUtterance).toBe("架空の書きかけ")
      expect(asided.speeches).toEqual(working.speeches)
      expect(asided.speechCalledInTurn).toBe(true)
      expect(asided.turn).toEqual(working.turn)
      expect(asided.nextTurnId).toBe(working.nextTurnId)
      expect(asided.records).toEqual([
        ...working.records,
        { ...ASIDE, time: { kind: "stamped", at: 500 } },
      ])
    })

    it("保留のあとの最初のセリフにだけ答えの印が付く", () => {
      const state = apply(
        requestEvent("架空の依頼"),
        speechEvent("架空の着手のセリフ"),
        ASIDE,
        speechEvent("架空の答え"),
        speechEvent("架空の続きのセリフ"),
      )

      expect(speechMarks(state)).toEqual([
        ["架空の着手のセリフ", false],
        ["架空の答え", true],
        ["架空の続きのセリフ", false],
      ])
    })

    it("report の締めのセリフには答えの印が付かない", () => {
      const closing = speechEvent("架空の締めのセリフ")
      const state = apply(
        requestEvent("架空の依頼"),
        ASIDE,
        reportEvent({ toolUseId: REPORT_CALL, closing }),
        closing,
      )

      expect(speechMarks(state)).toEqual([["架空の締めのセリフ", false]])
    })

    it("保留のままターンが終わると、turn-resumed で始まったターンのセリフに答えの印が付く", () => {
      const state = apply(
        requestEvent("架空の依頼"),
        ASIDE,
        TURN_FINISHED,
        { kind: "turn-resumed" },
        speechEvent("架空の答え"),
      )

      expect(speechMarks(state)).toEqual([["架空の答え", true]])
    })

    it("保留を取り込んだ印のある turn-finished で保留が外れ、続く turn-resumed のターンは補足のターンにならない", () => {
      const state = apply(
        requestEvent("架空の依頼"),
        ASIDE,
        { ...TURN_FINISHED, asideConsumed: true },
        { kind: "turn-resumed" },
        speechEvent("架空の続きのセリフ"),
      )

      expect(state.asideTurn.aside).toBe(false)
      expect(speechMarks(state)).toEqual([["架空の続きのセリフ", false]])
    })
  })

  it("finishedTurnCount は turn が running に戻っても前の値のまま、次の turn-finished で進む（サイドバーの使用量の行・トークン消費の画面の取り直しの合図。レビューの確認で見つかった不具合の再現）", () => {
    expect(INITIAL_SESSION_STATE.finishedTurnCount).toBe(0)

    // 時刻はすべて同じにする（凍らせたサーバの時計の下でもターンごとに違う値になること）。
    const at = 300
    const started = applySessionEvent(INITIAL_SESSION_STATE, requestEvent("ダミーの依頼"), at)
    const finished = applySessionEvent(
      started,
      { kind: "turn-finished", outcome: { kind: "completed" } },
      at,
    )
    expect(finished.finishedTurnCount).toBe(1)

    // 終わったあとにもう一度届いた終わりでは数えない（1ターンを二重に数えない）。
    const finishedTwice = applySessionEvent(
      finished,
      { kind: "turn-finished", outcome: { kind: "completed" } },
      at,
    )
    expect(finishedTwice.finishedTurnCount).toBe(1)
    const endedAfterFinish = applySessionEvent(
      finishedTwice,
      { kind: "session-ended", reason: "セッションが終了した" },
      at,
    )
    expect(endedAfterFinish.finishedTurnCount).toBe(1)

    const restarted = applySessionEvent(finished, requestEvent("次の依頼"), at)
    expect(restarted.turn.kind).toBe("running")
    expect(restarted.finishedTurnCount).toBe(1)

    const finishedAgain = applySessionEvent(
      restarted,
      { kind: "turn-finished", outcome: { kind: "completed" } },
      at,
    )
    expect(finishedAgain.finishedTurnCount).toBe(2)
  })

  it("始まっていないターンは session-ended でも終わらない（idle のまま）", () => {
    const ended = applySessionEvent(
      INITIAL_SESSION_STATE,
      { kind: "session-ended", reason: "セッションが終了した" },
      250,
    )

    expect(ended.turn).toEqual({ kind: "idle" })
    expect(ended.finishedTurnCount).toBe(0)
  })

  it("session-ended は理由を持ち、実行中のターンの終わった時刻を打つ（中断・異常終了でも経過時間表示が止まる。実行中のツールを一覧から落とすのは currentTurnSteps の仕事。test/browser/domain/turn-step.test.ts）", () => {
    const started = applySessionEvent(INITIAL_SESSION_STATE, requestEvent("ダミーの依頼"), 100)

    const ended = applySessionEvent(
      started,
      { kind: "session-ended", reason: "セッションが終了した" },
      250,
    )

    expect(ended.endedReason).toBe("セッションが終了した")
    expect(ended.turn).toEqual({
      kind: "finished",
      startedAt: 100,
      finishedAt: 250,
      ending: { kind: "ended" },
    })
  })
})
