import { describe, expect, it } from "vitest"

import {
  createReportImageShelf,
  type ReportImage,
  type ReportImageRead,
  releasedImageToolUseIds,
  reportImagePaths,
} from "../../../../../src/server/report/core/image/report-image-shelf.ts"
import type { ReportSection } from "../../../../../src/shared/report/report-block.ts"
import { drawnLeaves, reportOutline } from "../../../../../src/shared/report/report-outline.ts"
import type { StampedPendingAsk } from "../../../../../src/shared/session-driver/pending-ask.ts"
import type { SessionRecord } from "../../../../../src/shared/session/session-record.ts"

/** 格納先に置く画像の合計の上限。 */
const SHELF_LIMIT_BYTES = 64 * 1024 * 1024
import { reportOfSections } from "../../../../fixture/report-event.ts"
import { reportRecord, requestRecord } from "../../../../fixture/session-record.ts"
import { staticOf } from "../../../../fixture/static-component-list.ts"

// 画像は架空のバイト列（実物の画像は使わない）。
function fictionalImage(bytes: number): ReportImage {
  return { mediaType: "image/png", content: new Uint8Array(bytes) }
}

function readOf(image: ReportImage): ReportImageRead {
  return { kind: "read", image }
}

function leavesOf(sections: readonly ReportSection[]) {
  return drawnLeaves(reportOutline(staticOf(reportOfSections(sections).components)))
}

function imageSections(...paths: readonly string[]): readonly ReportSection[] {
  return [
    {
      heading: "",
      blocks: [
        ...paths.map((path) => ({
          kind: "image" as const,
          path,
          caption: "",
          notes: [],
          fold: "",
          aside: "",
        })),
        { kind: "text", text: "架空の本文。", fold: "", aside: "" },
      ],
    },
  ]
}

function questionRecord(toolUseId: string): SessionRecord {
  return {
    kind: "question",
    toolUseId,
    questions: [],
    answers: [],
    briefs: [],
    imageSizes: [],
    unshelvedImages: [],
  }
}

function pendingQuestion(id: string): StampedPendingAsk {
  return {
    kind: "question",
    id,
    questions: [],
    briefs: [],
    imageSizes: [],
    unshelvedImages: [],
    askedAt: 0,
  }
}

describe("createReportImageShelf", () => {
  it("読めた画像だけを置き、同じパスは1回だけ読む", () => {
    const shelf = createReportImageShelf()
    const read: string[] = []
    const image = fictionalImage(3)

    const { unshelved } = shelf.shelve(
      "toolu_a",
      ["架空/a.png", "架空/無い.png", "架空/a.png"],
      (path) => {
        read.push(path)
        return path === "架空/a.png" ? readOf(image) : { kind: "failed", cause: "missing" }
      },
    )

    expect(read).toEqual(["架空/a.png", "架空/無い.png"])
    // 読めなかったものはその原因、置けたが寸法を測れなかったものは読めない扱いで返る。
    expect(unshelved).toEqual([
      { path: "架空/無い.png", cause: "missing" },
      { path: "架空/a.png", cause: "unreadable" },
    ])
    expect(shelf.find("toolu_a", "架空/a.png")).toEqual(image)
    expect(shelf.find("toolu_a", "架空/無い.png")).toBeUndefined()
    expect(shelf.find("toolu_b", "架空/a.png")).toBeUndefined()
  })

  it("合計が上限を超えたら古く置いたものから捨て、いま置いたものは残す", () => {
    const shelf = createReportImageShelf()
    const half = readOf(fictionalImage(SHELF_LIMIT_BYTES / 2))

    shelf.shelve("toolu_old", ["a.png"], () => half)
    shelf.shelve("toolu_mid", ["a.png"], () => half)
    shelf.shelve("toolu_new", ["a.png"], () => readOf(fictionalImage(1)))

    expect(shelf.find("toolu_old", "a.png")).toBeUndefined()
    expect(shelf.find("toolu_mid", "a.png")).toBeDefined()
    expect(shelf.find("toolu_new", "a.png")).toBeDefined()

    shelf.shelve("toolu_huge", ["a.png"], () => readOf(fictionalImage(SHELF_LIMIT_BYTES + 1)))

    expect(shelf.find("toolu_mid", "a.png")).toBeUndefined()
    expect(shelf.find("toolu_new", "a.png")).toBeUndefined()
    expect(shelf.find("toolu_huge", "a.png")).toBeDefined()
  })

  it("release で id ごとの画像をまとめて捨てる", () => {
    const shelf = createReportImageShelf()
    shelf.shelve("toolu_a", ["a.png", "b.png"], () => readOf(fictionalImage(1)))

    shelf.release(["toolu_a", "toolu_unknown"])

    expect(shelf.find("toolu_a", "a.png")).toBeUndefined()
    expect(shelf.find("toolu_a", "b.png")).toBeUndefined()
  })
})

describe("reportImagePaths", () => {
  it("image の塊のパスだけを拾い、空のパスは除く", () => {
    expect(reportImagePaths(leavesOf(imageSections("架空/a.png", "", "架空/b.png")))).toEqual([
      "架空/a.png",
      "架空/b.png",
    ])
  })

  it("前後の Compare の画像の側のパスも拾い、ほかの種類の側は拾わない", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [
          {
            kind: "compare",
            title: "",
            relation: "before-after",
            sides: [
              { heading: "", kind: "image", path: "架空/before.png" },
              { heading: "", kind: "image", path: "架空/after.png" },
            ],
            fold: "",
            aside: "",
          },
          {
            kind: "compare",
            title: "",
            relation: "before-after",
            sides: [
              { heading: "", kind: "points", points: ["架空の1行"] },
              { heading: "", kind: "image", path: "" },
            ],
            fold: "",
            aside: "",
          },
        ],
      },
    ]

    expect(reportImagePaths(leavesOf(sections))).toEqual(["架空/before.png", "架空/after.png"])
  })

  it("選択肢の比較の案の画像のパスも拾い、空の画像は拾わない", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [
          {
            kind: "optionCompare",
            title: "架空の案の比較",
            options: [
              { name: "架空の案A", summary: "架空の要旨", picture: "架空/a.png" },
              { name: "架空の案B", summary: "架空の要旨", picture: "" },
              { name: "架空の案C", summary: "架空の要旨", picture: "架空/c.png" },
            ],
            criteria: [{ name: "架空の観点", values: ["架空の値", "架空の値", "架空の値"] }],
            fold: "",
            aside: "",
          },
        ],
      },
    ]

    expect(reportImagePaths(leavesOf(sections))).toEqual(["架空/a.png", "架空/c.png"])
  })

  it("確認済みの場面の画像のパスを書いた順に拾う", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [
          {
            kind: "shots",
            title: "架空の場面",
            items: [
              { path: "架空/wide.png", label: "架空の広い幅", width: 1400, status: "ok" },
              { path: "架空/narrow.png", label: "架空の狭い幅", width: 390, status: "warn" },
            ],
            fold: "",
            aside: "",
          },
        ],
      },
    ]

    expect(reportImagePaths(leavesOf(sections))).toEqual(["架空/wide.png", "架空/narrow.png"])
  })

  it("対等な compare の画像の側のパスも拾い、箇条の側は拾わない", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [
          {
            kind: "compare",
            title: "",
            relation: "versus",
            sides: [
              { heading: "架空の案A", kind: "image", path: "架空/a.png" },
              { heading: "架空の案B", kind: "points", points: ["架空の1行"] },
            ],
            fold: "",
            aside: "",
          },
        ],
      },
    ]

    expect(reportImagePaths(leavesOf(sections))).toEqual(["架空/a.png"])
  })
})

describe("releasedImageToolUseIds", () => {
  it("前の記録にあって後の記録に無いレポートの id を返す", () => {
    const kept = { ...reportRecord(), toolUseId: "toolu_kept" }
    const dropped = { ...reportRecord(), toolUseId: "toolu_dropped" }
    const added = { ...reportRecord(), toolUseId: "toolu_added" }

    expect(
      releasedImageToolUseIds(
        { records: [requestRecord(), dropped, kept], pending: [] },
        { records: [kept, requestRecord(), added], pending: [] },
      ),
    ).toEqual(["toolu_dropped"])
  })

  it("答え待ちから記録へ移った質問は捨てず、答えずに答え待ちを抜けた質問と記録から落ちた質問は捨てる", () => {
    expect(
      releasedImageToolUseIds(
        { records: [], pending: [pendingQuestion("toolu_answered")] },
        { records: [questionRecord("toolu_answered")], pending: [] },
      ),
    ).toEqual([])
    expect(
      releasedImageToolUseIds(
        { records: [], pending: [pendingQuestion("toolu_denied")] },
        { records: [], pending: [] },
      ),
    ).toEqual(["toolu_denied"])
    expect(
      releasedImageToolUseIds(
        { records: [questionRecord("toolu_old")], pending: [] },
        { records: [requestRecord()], pending: [] },
      ),
    ).toEqual(["toolu_old"])
  })
})
