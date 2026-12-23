import { describe, expect, it } from "vitest"

import {
  countedSchema,
  hasComparisonOrImageOf,
  PAST_BLOCK_FIELDS,
  PAST_BLOCK_KINDS,
  recordSchema,
  rejectionSchema,
  speechCountSchema,
  speechRejectionSchema,
} from "../../../scripts/runtime/report-usage-row.ts"
import { modifiedWithoutVisualSection } from "../../../scripts/runtime/report-usage-section.ts"
import { REPORT_USAGE_FORMAT_VERSION } from "../../../src/server/report/core/usage/report-usage-record.ts"

describe("集計が読む記録の形", () => {
  const acceptedRow = {
    at: "2026-09-22T09:00:00+09:00",
    sessionId: "claude-session-1",
    driver: "sdk",
    figureKind: "none",
    noneReason: "short-answer",
    sectionShapeTags: [],
    sectionBlockKinds: [],
    forbiddenShapeSectionCount: 0,
    forbiddenShapeBlocks: [],
    blockKinds: ["text"],
    blockFields: [],
    notations: [],
    containedNotations: [],
    escapeNotations: [],
    unknownBlockCount: 0,
    listStyles: [],
    mermaidKinds: [],
    componentNames: ["Section", "Markdown"],
    markdownNotationKinds: ["quote"],
    hasModifiedFiles: false,
    hasComparisonOrImage: false,
    forTask: false,
    hasFigure: false,
    readImageWithoutImageBlock: false,
    emphasisCount: 0,
    graphEdgeCount: 0,
    graphUnlabeledEdgeCount: 0,
    graphNodeCount: 0,
    hasUnverifiedCheck: false,
    hasHowToVerify: false,
    taskGenre: "none",
    taskOutcome: "none",
    hasFavor: false,
    hasSourceReference: false,
    shortTable: false,
    argumentChars: { total: 0, fields: {} },
    inheritedFields: [],
  }

  it("hasModifiedFiles の欄が無い現行の版の行を読め、modified ありには数えない", () => {
    const { hasModifiedFiles: _dropped, ...rest } = acceptedRow
    const current = recordSchema.safeParse({ v: REPORT_USAGE_FORMAT_VERSION, ...rest })

    expect(current.success).toBe(true)
    expect(current.success && modifiedWithoutVisualSection([current.data])).toMatch(
      /modified あり\s+0 /,
    )
  })

  it("版24の行(部品の名前の欄がある)は読め、版23の行は読まない", () => {
    const current = recordSchema.safeParse({ v: REPORT_USAGE_FORMAT_VERSION, ...acceptedRow })
    const old = recordSchema.safeParse({ v: 23, ...acceptedRow })

    expect(current.success).toBe(true)
    expect(current.success && current.data.componentNames).toEqual(["Section", "Markdown"])
    expect(old.success).toBe(false)
  })

  it("つまみと式の数の欄が無い行は 0 と読む", () => {
    const old = recordSchema.safeParse({ v: 26, ...acceptedRow })

    expect(old.success && [old.data.parameterCount, old.data.expressionPropCount]).toEqual([0, 0])
  })

  it.each([24, 25, 26, 27, 28])(
    "報告のパターンの欄が無い版%iの行も読め、パターンは無いと読む",
    (v) => {
      const past = recordSchema.safeParse({ v, ...acceptedRow })

      expect(past.success).toBe(true)
      expect(past.success && past.data.pattern).toBeUndefined()
    },
  )

  it("版29の行は報告のパターンを読める", () => {
    const row = recordSchema.safeParse({ v: 29, ...acceptedRow, pattern: "answer" })

    expect(row.success && row.data.pattern).toBe("answer")
  })

  it("述語の数の欄が無い版30の行も、欄がある版31の行も読め、版30の行は述語の数が無いと読む", () => {
    const past = recordSchema.safeParse({ v: 30, ...acceptedRow, pattern: "answer" })
    const current = recordSchema.safeParse({
      v: 31,
      ...acceptedRow,
      pattern: "answer",
      predicateCounts: { wagoVerbCount: 3, sahenCount: 1 },
    })

    expect(past.success && past.data.predicateCounts).toBeUndefined()
    expect(current.success && current.data.predicateCounts).toEqual({
      wagoVerbCount: 3,
      sahenCount: 1,
    })
  })

  it("計測の段階の項目名の欄が無い行も、欄がある行も読め、欄の無い行は項目名が無いと読む", () => {
    const past = recordSchema.safeParse({ v: 32, ...acceptedRow, pattern: "answer" })
    const current = recordSchema.safeParse({
      v: REPORT_USAGE_FORMAT_VERSION,
      ...acceptedRow,
      pattern: "answer",
      measuredWordSpellings: ["確かめる", "札"],
    })

    expect(past.success && past.data.measuredWordSpellings).toBeUndefined()
    expect(current.success && current.data.measuredWordSpellings).toEqual(["確かめる", "札"])
  })

  it("版24までの行の旧い欄の名前（hasBeforeAfterOrImage）と塊の種類（beforeAfter）も、別の名前のまま読める", () => {
    const { hasComparisonOrImage: _renamed, ...rest } = acceptedRow
    const past = recordSchema.safeParse({
      v: 24,
      ...rest,
      hasBeforeAfterOrImage: true,
      blockKinds: ["beforeAfter"],
      blockFields: ["beforeAfterRegion"],
    })

    expect(past.success).toBe(true)
    expect(past.success && hasComparisonOrImageOf(past.data)).toBe(true)
    expect(past.success && past.data.blockKinds).toEqual(["beforeAfter"])
    expect(PAST_BLOCK_KINDS).toEqual(["beforeAfter"])
    expect(PAST_BLOCK_FIELDS).toEqual(["beforeAfterRegion"])
  })

  it("差し戻しの行は時刻を読み、時刻の無い行は読まない", () => {
    const rejected = {
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "rejected",
      sessionId: "claude-session-1",
      driver: "sdk",
      reasons: ["plain-word"],
      argumentChars: { total: 10, fields: {} },
      inheritedFields: [],
    }

    expect(
      rejectionSchema.safeParse({ ...rejected, at: "2026-09-22T09:05:00+09:00" }).data?.at,
    ).toBe("2026-09-22T09:05:00+09:00")
    expect(rejectionSchema.safeParse(rejected).success).toBe(false)
  })

  it("直後の依頼の行(followed)は、どの形にも当たらず読み飛ばされる", () => {
    const followed = {
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "followed",
      at: "2026-09-22T09:05:00+09:00",
      sessionId: "claude-session-1",
      driver: "sdk",
      restated: true,
    }

    expect(recordSchema.safeParse(followed).success).toBe(false)
    expect(rejectionSchema.safeParse(followed).success).toBe(false)
    expect(countedSchema.safeParse(followed).success).toBe(false)
  })

  it("セリフの差し戻しの行は、セリフの差し戻しの形にだけ当たり、report の受け付け・差し戻し・counted には数えない", () => {
    const speechRejected = {
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "speech-rejected",
      at: "2026-09-22T09:05:00+09:00",
      sessionId: "claude-session-1",
      driver: "sdk",
      reason: "plain-word",
      plainWordSpellings: ["再演"],
    }

    expect(speechRejectionSchema.safeParse(speechRejected).data).toMatchObject({
      reason: "plain-word",
      plainWordSpellings: ["再演"],
    })
    expect(recordSchema.safeParse(speechRejected).success).toBe(false)
    expect(rejectionSchema.safeParse(speechRejected).success).toBe(false)
    expect(countedSchema.safeParse(speechRejected).success).toBe(false)
  })

  it("セリフの計測の行は、セリフの計測の形にだけ当たり、セリフの差し戻しと report の行には数えない", () => {
    const speechCounted = {
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "speech-counted",
      at: "2026-09-22T09:05:00+09:00",
      sessionId: "claude-session-1",
      driver: "sdk",
      measuredWordSpellings: ["確かめる", "札"],
    }

    expect(speechCountSchema.safeParse(speechCounted).data).toMatchObject({
      measuredWordSpellings: ["確かめる", "札"],
    })
    expect(speechRejectionSchema.safeParse(speechCounted).success).toBe(false)
    expect(recordSchema.safeParse(speechCounted).success).toBe(false)
    expect(rejectionSchema.safeParse(speechCounted).success).toBe(false)
    expect(countedSchema.safeParse(speechCounted).success).toBe(false)
  })
})
