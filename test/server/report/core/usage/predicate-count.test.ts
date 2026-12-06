import { describe, expect, it } from "vitest"

import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import {
  predicateCountsInSpeech,
  predicateCountsOf,
} from "../../../../../src/server/report/core/usage/predicate-count.ts"
import { reportOutline } from "../../../../../src/shared/report/report-outline.ts"
import { draft, markdown, reportDraftText } from "../../../../fixture/report-draft-block.ts"

const countsOf = (report: ReportDraft) =>
  predicateCountsOf(report, reportOutline(report.components))

describe("predicateCountsOf", () => {
  it("和語の動詞の語幹を数える", () => {
    expect(countsOf(draft([reportDraftText("架空の値を確かめた。設定を直した。")]))).toEqual({
      wagoVerbCount: 2,
      sahenCount: 0,
    })
  })

  it("漢語・カタカナ語にサ変の語尾が続く箇所を数える", () => {
    expect(countsOf(draft([reportDraftText("架空の設定を変更した。検証完了。")]))).toEqual({
      wagoVerbCount: 0,
      sahenCount: 2,
    })
  })

  it("引用・インラインコード・コードブロックの中は数えない", () => {
    const body = [
      "> 引用の中で直した。",
      "",
      "本文で直した。`コードで直した` を置く。",
      "",
      "```text",
      "コードブロックで直した。設定を変更した。",
      "```",
    ].join("\n")

    expect(countsOf(draft([markdown(body)]))).toEqual({ wagoVerbCount: 1, sahenCount: 0 })
  })

  it("語幹の前の字の条件に当たる箇所は和語の動詞に数えない", () => {
    expect(countsOf(draft([reportDraftText("架空の表を見直す。")]))).toEqual({
      wagoVerbCount: 0,
      sahenCount: 0,
    })
    expect(countsOf(draft([reportDraftText("架空の在庫が不足している。")]))).toEqual({
      wagoVerbCount: 0,
      sahenCount: 1,
    })
  })
})

describe("predicateCountsInSpeech", () => {
  it("セリフの地の文の和語の動詞とサ変を数え、インラインコードの中は数えない", () => {
    expect(
      predicateCountsInSpeech(
        "架空の設定を直したよ。テストも確認した。`直して変更した` は置いておくね",
      ),
    ).toEqual({ wagoVerbCount: 1, sahenCount: 1 })
  })
})
