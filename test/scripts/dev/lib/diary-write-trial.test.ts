import { describe, expect, test } from "vitest"

import {
  isInsideRepository,
  measureLines,
  measureTrial,
  type TrialParagraph,
} from "../../../../scripts/dev/lib/diary-write-trial.ts"

const doneTasks = [
  { id: "T-1", summary: "一つ目" },
  { id: "T-2", summary: "二つ目" },
  { id: "T-3", summary: "三つ目" },
]

const placed: TrialParagraph = {
  body: "きょうは三つ片づいた🎉",
  expression: "happy",
  bookmark: { kind: "placed", taskId: "T-2", summary: "二つ目", reason: "理由" },
}

describe("measureTrial", () => {
  test("しおりの位置は依頼の一覧の1始まり、字数はコードポイントで数える", () => {
    const measure = measureTrial({
      requestText: "依頼文🎉",
      doneTasks,
      elapsedMs: 4200,
      paragraphs: [placed],
    })
    expect(measure).toEqual({
      requestChars: 4,
      elapsedMs: 4200,
      outcome: "written",
      bodyChars: 11,
      bookmarkPosition: 2,
      doneCount: 3,
      expression: "happy",
    })
  })

  test("段落が無ければ書けなかった、しおりが無ければ位置を持たない", () => {
    expect(
      measureTrial({ requestText: "あ", doneTasks, elapsedMs: 0, paragraphs: [] }).outcome,
    ).toBe("failed")
    const none = measureTrial({
      requestText: "あ",
      doneTasks,
      elapsedMs: 0,
      paragraphs: [{ ...placed, bookmark: { kind: "none" } }],
    })
    expect(none.bookmarkPosition).toBeUndefined()
  })
})

describe("measureLines", () => {
  test("数と語だけの行で、本文を含まない", () => {
    const lines = measureLines(
      measureTrial({ requestText: "依頼", doneTasks, elapsedMs: 1500, paragraphs: [placed] }),
    )
    expect(lines).toEqual([
      "依頼文の字数: 2",
      "所要: 1.5 秒",
      "受け付けの結果: 受け付けた",
      "本文の字数: 11",
      "しおり: 2 番目（3 件中）",
      "表情: happy",
    ])
    expect(lines.join("\n")).not.toContain(placed.body)
  })
})

describe("isInsideRepository", () => {
  test.each([
    { out: "/repo", inside: true },
    { out: "/repo/tmp/out", inside: true },
    { out: "/repo-other/out", inside: false },
    { out: "/tmp/out", inside: false },
  ])("$out は中か: $inside", ({ out, inside }) => {
    expect(isInsideRepository(out, "/repo")).toBe(inside)
  })
})
