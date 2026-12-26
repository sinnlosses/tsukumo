import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../src/browser/domain/main-view/main-view-entry.ts"
import { mainViewTurns } from "../../../src/browser/domain/main-view/main-view.ts"
import {
  MAX_SESSION_STATE_TURNS,
  type SessionRecord,
} from "../../../src/shared/session/session-record.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { latestSpeechOf, turnSpeeches } from "../../../src/shared/session/turn-speech.ts"
import {
  compactBoundaryRecord,
  detailRecord,
  requestRecord,
  speechRecord,
} from "../../fixture/session-record.ts"

/** メインビューに出すやり取りの数（仕事の記録の集計期間と同じ）。 */
const MAX_MAIN_VIEW_TURNS = MAX_SESSION_STATE_TURNS.work

/** 依頼より前のまとまりの番号。 */
const PRE_REQUEST_TURN_ID = -1

describe("latestSpeechOf（最新のセリフ）", () => {
  const PAST = [
    requestRecord({ turnId: 0 }),
    speechRecord({ text: "架空のセリフ1" }),
    requestRecord({ turnId: 1 }),
  ]

  it("今の吹き出しがあれば、その最後を返す", () => {
    const speeches = [{ text: "架空の今のセリフ1" }, { text: "架空の今のセリフ2" }]
    expect(latestSpeechOf({ speeches, records: PAST })).toBe("架空の今のセリフ2")
  })

  it("今の吹き出しが無ければ、記録をさかのぼって最後に出した1件を返す", () => {
    expect(latestSpeechOf({ speeches: [], records: PAST })).toBe("架空のセリフ1")
  })

  it("1件も無ければ undefined", () => {
    expect(latestSpeechOf({ speeches: [], records: [requestRecord()] })).toBeUndefined()
  })
})

describe("turnSpeeches（依頼を境目にセリフを分ける）", () => {
  it("依頼ごとに分かれ、各ターンのセリフだけを古い→新しいの順で返す", () => {
    const turns = turnSpeeches([
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフA" }),
      detailRecord("1つ目のレポート"),
      speechRecord({ text: "1つ目のセリフB" }),
      requestRecord({ text: "2つ目の依頼", turnId: 1 }),
      speechRecord({ text: "2つ目のセリフ" }),
    ])

    expect(turns.map((turn) => turn.speeches.map((speech) => speech.text))).toEqual([
      ["1つ目のセリフA", "1つ目のセリフB"],
      ["2つ目のセリフ"],
    ])
  })

  it("セリフの無いターンは空になる（ターン自体は消えない）", () => {
    const turns = turnSpeeches([
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフ" }),
      requestRecord({ text: "2つ目の依頼", turnId: 1 }),
      detailRecord("2つ目のレポート"),
      requestRecord({ text: "3つ目の依頼", turnId: 2 }),
      speechRecord({ text: "3つ目のセリフ" }),
    ])

    expect(turns.map((turn) => turn.speeches.map((speech) => speech.text))).toEqual([
      ["1つ目のセリフ"],
      [],
      ["3つ目のセリフ"],
    ])
    expect(turns[1]?.expression).toBeUndefined()
  })

  it("同じ記録の配列で2回呼ぶと、同じ参照を返す（呼び手ごとに畳み直さない）", () => {
    const records = [requestRecord({ turnId: 0 }), speechRecord({ text: "架空のセリフ" })]

    expect(turnSpeeches(records)).toBe(turnSpeeches(records))
    expect(turnSpeeches([...records])).not.toBe(turnSpeeches(records))
  })

  it("セリフごとの時刻をそのまま運ぶ（組み直した分の restored も変えない）", () => {
    const turns = turnSpeeches([
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "セリフA", time: { kind: "stamped", at: 1000 } }),
      speechRecord({ text: "セリフB", time: { kind: "restored" } }),
    ])

    expect(turns[0]?.speeches.map((speech) => speech.time)).toEqual([
      { kind: "stamped", at: 1000 },
      { kind: "restored" },
    ])
  })

  it("表情はそのターンの最後のセリフのもの", () => {
    const turns = turnSpeeches([
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフA", expression: "proud" }),
      speechRecord({ text: "1つ目のセリフB", expression: "default" }),
      requestRecord({ text: "2つ目の依頼", turnId: 1 }),
      speechRecord({ text: "2つ目のセリフ", expression: "proud" }),
    ])

    expect(turns.map((turn) => turn.expression)).toEqual(["default", "proud"])
  })

  it("各ターンに依頼の文面が付き、依頼より前のまとまりには付かない", () => {
    const turns = turnSpeeches([
      speechRecord({ text: "依頼より前のセリフ" }),
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフ" }),
    ])

    expect(turns.map((turn) => turn.request)).toEqual([undefined, "1つ目の依頼"])
  })
})

function viewTurnIdsOf(records: readonly SessionRecord[]): readonly number[] {
  return mainViewTurns(
    mainViewEntries({ ...INITIAL_SESSION_STATE, records }),
    { report: false, utterance: false },
    true,
  ).map((turn) => turn.id)
}

describe("turnSpeeches（通し番号）", () => {
  it("ターンの通し番号が mainViewTurns と揃う", () => {
    const records: readonly SessionRecord[] = [
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフ" }),
      detailRecord("1つ目のレポート"),
      requestRecord({ text: "2つ目の依頼", turnId: 1 }),
      detailRecord("2つ目のレポート"),
      requestRecord({ text: "3つ目の依頼", turnId: 2 }),
      speechRecord({ text: "3つ目のセリフ" }),
      detailRecord("3つ目のレポート"),
    ]

    expect(turnSpeeches(records).map((turn) => turn.id)).toEqual(viewTurnIdsOf(records))
  })

  it("最初の依頼より前にレポートがあるときも、通し番号が mainViewTurns と揃う", () => {
    const records: readonly SessionRecord[] = [
      detailRecord("依頼より前のレポート"),
      speechRecord({ text: "依頼より前のセリフ" }),
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフ" }),
      requestRecord({ text: "2つ目の依頼", turnId: 1 }),
      speechRecord({ text: "2つ目のセリフ" }),
    ]

    const speechTurns = turnSpeeches(records)

    expect(speechTurns.map((turn) => turn.id)).toEqual(viewTurnIdsOf(records))
    // 依頼より前のまとまり（`PRE_REQUEST_TURN_ID`）にも、そのぶんのセリフが入る。
    expect(speechTurns[0]).toEqual({
      id: PRE_REQUEST_TURN_ID,
      request: undefined,
      speeches: [
        {
          text: "依頼より前のセリフ",
          expression: "default",
          time: { kind: "stamped", at: 0 },
          source: "speak",
        },
      ],
      expression: "default",
    })
  })

  it("先頭が圧縮の区切りだけのときは、通し番号が mainViewTurns と揃う（前のまとまりを作らない）", () => {
    const records: readonly SessionRecord[] = [
      compactBoundaryRecord(),
      requestRecord({ text: "1つ目の依頼", turnId: 0 }),
      speechRecord({ text: "1つ目のセリフ" }),
    ]

    const speechTurns = turnSpeeches(records)

    expect(speechTurns.map((turn) => turn.id)).toEqual(viewTurnIdsOf(records))
    expect(speechTurns).toEqual([
      {
        id: 0,
        request: "1つ目の依頼",
        speeches: [
          {
            text: "1つ目のセリフ",
            expression: "default",
            time: { kind: "stamped", at: 0 },
            source: "speak",
          },
        ],
        expression: "default",
      },
    ])
  })

  it(`直近${String(MAX_MAIN_VIEW_TURNS)}ターンに絞られたあとも、集計期間の中の番号でそのターンのセリフが引ける`, () => {
    const turnCount = MAX_MAIN_VIEW_TURNS + 2
    const records: readonly SessionRecord[] = Array.from({ length: turnCount }, (_, index) => [
      requestRecord({ text: `依頼${String(index)}`, turnId: index }),
      speechRecord({ text: `セリフ${String(index)}` }),
      detailRecord(`レポート${String(index)}`),
    ]).flat()

    const viewTurnIds = viewTurnIdsOf(records)
    const speechTurns = turnSpeeches(records)

    const expectedIds = Array.from(
      { length: MAX_MAIN_VIEW_TURNS },
      (_, index) => turnCount - MAX_MAIN_VIEW_TURNS + index,
    )
    expect(viewTurnIds).toEqual(expectedIds)
    expect(
      viewTurnIds.map((id) =>
        speechTurns.find((candidate) => candidate.id === id)?.speeches.map((speech) => speech.text),
      ),
    ).toEqual(expectedIds.map((id) => [`セリフ${String(id)}`]))
  })
})
