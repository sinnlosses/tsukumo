import { describe, expect, it } from "vitest"

import { printHeadOf } from "../../../../../../src/browser/components/page/conversation/domain/print-head.ts"
import type { MainViewRequest } from "../../../../../../src/browser/domain/main-view/main-view-shape.ts"

const TIME_ZONE = "Asia/Tokyo"
const AT = Temporal.ZonedDateTime.from(`2026-12-18T09:05:30+09:00[${TIME_ZONE}]`).epochMilliseconds

function request(text: string, at?: number): MainViewRequest {
  return { text, images: [], documents: [], ...(at === undefined ? {} : { at }) }
}

describe("printHeadOf", () => {
  it("依頼の1行目と、読む人のタイムゾーンの日時を分まで出す", () => {
    expect(printHeadOf({ request: request("\n  架空の依頼  \n二行目", AT) }, TIME_ZONE)).toEqual({
      kind: "head",
      request: "架空の依頼",
      at: "2026-12-18 09:05",
    })
  })

  it("時刻の無い依頼は日時を省く", () => {
    expect(printHeadOf({ request: request("架空の依頼") }, TIME_ZONE)).toEqual({
      kind: "head",
      request: "架空の依頼",
    })
  })

  it("依頼の無いやり取りは頭の行を出さない", () => {
    expect(printHeadOf({}, TIME_ZONE)).toEqual({ kind: "none" })
  })
})
