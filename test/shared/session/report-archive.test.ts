import { describe, expect, it } from "vitest"

import {
  parseReportArchiveId,
  readReportArchiveImageRoute,
} from "../../../src/shared/session/report-archive.ts"

describe("readReportArchiveImageRoute", () => {
  it("1件の ID と、写した画像のファイル名に読む", () => {
    expect(readReportArchiveImageRoute("2026-01-02-030405-toolu_1/12.webp")).toEqual({
      id: "2026-01-02-030405-toolu_1",
      file: "12.webp",
    })
  })

  it.each([
    ["ファイル名が無い", "2026-01-02-030405-toolu_1"],
    ["ファイル名が空", "2026-01-02-030405-toolu_1/"],
    ["ID の形が違う", "toolu_1/1.png"],
    ["番号でない名前", "2026-01-02-030405-toolu_1/report.json"],
    ["拡張子が無い", "2026-01-02-030405-toolu_1/1"],
    ["親へ上がる", "2026-01-02-030405-toolu_1/../1.png"],
    ["逃がした区切り", "2026-01-02-030405-toolu_1/..%2F1.png"],
    ["絶対パス", "2026-01-02-030405-toolu_1//1.png"],
  ])("形が違えば undefined: %s", (_name, rest) => {
    expect(readReportArchiveImageRoute(rest)).toBeUndefined()
  })
})

describe("parseReportArchiveId", () => {
  it.each([
    "2026-01-02-030405-toolu_01AbC",
    "2026-01-02-030405-fake-report-1",
    `2026-01-02-030405-${"a".repeat(128)}`,
  ])("日付・時刻・toolUseId の並びを通す: %s", (value) => {
    expect(parseReportArchiveId(value)).toBe(value)
  })

  it.each([
    ["空", ""],
    ["時刻が無い", "2026-01-02-toolu_1"],
    ["toolUseId が無い", "2026-01-02-030405-"],
    ["toolUseId が長い", `2026-01-02-030405-${"a".repeat(129)}`],
    ["親へ上がる", "2026-01-02-030405-../../x"],
    ["日付の側で親へ上がる", "../../-01-02-030405-toolu_1"],
    ["区切りを含む", "2026-01-02-030405-a/b"],
    ["一時の名前", "2026-01-02-030405-toolu_1.0123456789ab.tmp"],
    ["改行を含む", "2026-01-02-030405-toolu_1\n"],
  ])("パスに組めない綴りは undefined: %s", (_name, value) => {
    expect(parseReportArchiveId(value)).toBeUndefined()
  })
})
