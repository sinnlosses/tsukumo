import { describe, expect, it } from "vitest"

import {
  READING_REPORT_ATTRIBUTE,
  READING_ROW_ATTRIBUTE,
  rowMarkOf,
  stepMarkOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reading-mark.ts"
import { streamItemsOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/stream-item-list.ts"
import { conversationStreamRows } from "../../../../../../../../src/browser/domain/main-view/conversation-stream.ts"
import { splitIntoTurns } from "../../../../../../../../src/shared/session/turn.ts"
import {
  asideRecord,
  requestRecord,
  speechRecord,
} from "../../../../../../../fixture/session-record.ts"
import { step, turn, turnBodyText } from "../../../../../../../fixture/turn.ts"

function marksOf(turnId: number): readonly (string | undefined)[] {
  const [first] = splitIntoTurns([requestRecord(), speechRecord({ text: "一言" }), asideRecord()])
  if (first === undefined) {
    throw new Error("やり取りが無い")
  }
  return streamItemsOf(conversationStreamRows(first), turn([])).map((item) =>
    rowMarkOf(turnId, item),
  )
}

describe("rowMarkOf", () => {
  it("行の印は、やり取りの番号で始まる", () => {
    expect(marksOf(3)).toEqual(["3/request", "3/say:0", "3/aside:1"])
  })

  it("別のやり取りの同じ位置の行は、違う印になる", () => {
    const first = marksOf(1)
    const second = marksOf(2)

    expect(first.filter((mark) => second.includes(mark))).toEqual([])
  })
})

describe("stepMarkOf", () => {
  it("記録の本文の印はやり取りの番号を含み、レポートの印は toolUseId だけを持つ", () => {
    const detail = step({
      id: 0,
      body: turnBodyText("本文"),
      origin: { kind: "detail", position: 4 },
    })
    const report = step({
      id: 1,
      body: turnBodyText("本文"),
      origin: { kind: "tool-report", toolUseId: "report-1" },
    })

    expect(stepMarkOf(1, detail)).toEqual({ [READING_ROW_ATTRIBUTE]: "1/body:4" })
    expect(stepMarkOf(2, detail)).toEqual({ [READING_ROW_ATTRIBUTE]: "2/body:4" })
    expect(stepMarkOf(1, report)).toEqual({ [READING_REPORT_ATTRIBUTE]: "report-1" })
  })
})
