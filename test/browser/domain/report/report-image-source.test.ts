import { describe, expect, it } from "vitest"

import {
  reportImageProps,
  type ReportImageSource,
} from "../../../../src/browser/domain/report/report-image-source.ts"
import { checkedReportArchiveId } from "../../../fixture/report-archive.ts"

/** 保存した1件の画像の `src`・寸法・置けなかった画像を測る。値は架空。 */

const ARCHIVED: ReportImageSource = {
  kind: "archived",
  id: checkedReportArchiveId("2026-01-02-030405-toolu_1"),
  images: [{ path: "架空/a.png", file: "1.png", width: 320, height: 180 }],
  unshelved: [{ path: "架空/missing.png", cause: "missing" }],
}

describe("reportImageProps（保存した1件）", () => {
  it("写した画像は保存先の経路と寸法を返す", () => {
    expect(reportImageProps(ARCHIVED, "架空/a.png")).toStrictEqual({
      src: "/report-archive-image/2026-01-02-030405-toolu_1/1.png",
      size: { width: 320, height: 180 },
    })
  })

  it("置けなかった画像は src を持たず、原因を返す", () => {
    expect(reportImageProps(ARCHIVED, "架空/missing.png")).toStrictEqual({
      failure: { path: "架空/missing.png", cause: "missing" },
    })
  })

  it("写しの無いパスは、手放した画像にする", () => {
    expect(reportImageProps(ARCHIVED, "架空/other.png")).toStrictEqual({
      failure: { path: "架空/other.png", cause: "released" },
    })
  })
})
