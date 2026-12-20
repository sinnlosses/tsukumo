import { describe, expect, it } from "vitest"

import {
  asidePromptText,
  asideReadingOf,
} from "../../../../src/server/session-driver/core/aside-prompt.ts"

const PAST_NOTES = [
  "tsukumo の差し込み。利用者が送った補足メッセージで、作業の依頼ではない。作業は始めず `speak` を 1 回で答え、`report` は呼ばない",
  "tsukumo の差し込み。委譲中に利用者が送った補足メッセージ。`speak` を 1 回で答え、`report` は呼ばない",
]

describe("asideReadingOf", () => {
  it("今の説明の包みから本文と指した所を読み戻す", () => {
    expect(asideReadingOf(asidePromptText("架空の問い"))).toEqual({ text: "架空の問い" })
    expect(asideReadingOf(asidePromptText("架空の問い", { component: "架空の表" }))).toEqual({
      text: "架空の問い",
      targetParts: ["架空の表"],
    })
  })

  it("今の説明は途中に届いたときの答え方も言う", () => {
    expect(asidePromptText("架空の問い")).toContain("作業の途中に届いたら")
  })

  it.each(PAST_NOTES)("前の説明（%s）の包みからも本文を読み戻す", (note) => {
    expect(asideReadingOf(`<tsukumo-aside>\n${note}\n架空の問い\n</tsukumo-aside>`)).toEqual({
      text: "架空の問い",
    })
  })
})
