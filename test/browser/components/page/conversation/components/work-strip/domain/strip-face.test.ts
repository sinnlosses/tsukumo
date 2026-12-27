import { describe, expect, it } from "vitest"

import type { Doing } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/now-step-statement.ts"
import {
  stripFaceOf,
  type StripFace,
  type StripFaceSource,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/strip-face.ts"

const doing: Doing = {
  kind: "doing",
  tool: "",
  target: "架空の対象",
  particle: "",
  verb: "読んでいます",
  mono: false,
  elapsed: "",
  aside: "",
  retryDetail: "",
  toolKind: "read",
}

const none = { kind: "none" } as const
const estimate = { kind: "shown", low: 4, high: 5 } as const
const lanes = { kind: "lanes", tabs: [], soleTitle: "架空の題" } as const

function sourceOf(
  strip: Partial<StripFaceSource["strip"]>,
  rest: Partial<Omit<StripFaceSource, "strip">> = {},
): StripFaceSource {
  return {
    strip: {
      result: "working",
      mark: "dot",
      headLabel: "架空のフェーズ",
      shortHeadLabel: "架空のフェーズ",
      statement: "",
      statementTone: "quiet",
      estimate: none,
      lanePick: none,
      steps: { elapsedLabel: "経過 6分" },
      ...strip,
    },
    now: none,
    position: { kind: "shown", text: "2/3" },
    opener: "popover",
    ...rest,
  }
}

const shownNow = { kind: "shown", statement: doing } as const
const nowDetail = { kind: "now", statement: doing } as const

function wordDetail(text: string, tone: "quiet" | "ng" = "quiet"): StripFace["detail"] {
  return { kind: "word", text, tone }
}

describe("stripFaceOf", () => {
  // 列は ADR 0184 論点1の表の、下段の語と右の数。
  it.each([
    ["作業中", sourceOf({ estimate }, { now: shownNow }), nowDetail, "2/3", estimate, "経過 6分"],
    [
      "並列のフェーズ",
      sourceOf(
        { headLabel: "架空A・架空B", estimate },
        { now: shownNow, position: { kind: "shown", text: "2・3/4" } },
      ),
      nowDetail,
      "2・3/4",
      estimate,
      "経過 6分",
    ],
    ["範囲の数が未定", sourceOf({}, { now: shownNow }), nowDetail, "2/3", none, "経過 6分"],
    [
      "バックグラウンドで作業中",
      sourceOf({ result: "background", statement: "架空の待ち", estimate }),
      wordDetail("架空の待ち"),
      "2/3",
      estimate,
      "経過 6分",
    ],
    [
      "答え待ち",
      sourceOf({ result: "awaiting-answer", statement: "質問 1件" }),
      wordDetail("質問 1件"),
      "2/3",
      none,
      "経過 6分",
    ],
    [
      "止めた",
      sourceOf({ result: "stopped", mark: "square", statement: "架空のフェーズの途中" }),
      wordDetail("架空のフェーズの途中"),
      "2/3",
      none,
      "経過 6分",
    ],
    ["失敗", sourceOf({ result: "failed", mark: "cross" }), none, "2/3", none, "経過 6分"],
    [
      "完了",
      sourceOf({ result: "done", mark: "check" }, { position: none }),
      none,
      "",
      none,
      "経過 6分",
    ],
    [
      "ワークプランの無いターン",
      sourceOf({ headLabel: "作業中" }, { now: shownNow, position: none }),
      nowDetail,
      "",
      none,
      "経過 6分",
    ],
    [
      "止めたレーン",
      sourceOf({ statement: "架空の事情", statementTone: "ng", lanePick: lanes }),
      wordDetail("架空の事情", "ng"),
      "",
      none,
      "経過 6分",
    ],
    [
      "マージ済みのレーン",
      sourceOf({ headLabel: "マージ済み", lanePick: lanes }, { position: { kind: "none" } }),
      none,
      "",
      none,
      "経過 6分",
    ],
  ])("%s", (_name, source, detail, position, remaining, elapsed) => {
    const face = stripFaceOf(source)

    expect(face.detail).toEqual(detail)
    expect(face.position).toBe(position)
    expect(face.estimate).toEqual(remaining)
    expect(face.elapsed).toBe(elapsed)
    expect(face.tabs).toEqual(source.strip.lanePick)
    expect(face.headline.text).toBe(source.strip.headLabel)
    expect(face.headline.tone).toBe(source.strip.result === "awaiting-answer" ? "warn" : "ink")
  })

  it("狭い頭は一文と目安を出さず、位置と経過を残す", () => {
    const face = stripFaceOf(sourceOf({ estimate }, { now: shownNow, opener: "sheet" }))

    expect(face).toMatchObject({
      detail: none,
      estimate: none,
      position: "2/3",
      elapsed: "経過 6分",
    })
  })

  it("狭い頭の答え待ちは、経過の代わりに件数を出す", () => {
    const face = stripFaceOf(
      sourceOf({ result: "awaiting-answer", statement: "許可 2件" }, { opener: "sheet" }),
    )

    expect(face.elapsed).toBe("許可 2件")
  })

  it("狭い頭のレーンのある依頼は、位置も経過もタスクの題も出さない", () => {
    const face = stripFaceOf(sourceOf({ lanePick: lanes }, { opener: "sheet" }))

    expect(face).toMatchObject({ position: "", elapsed: "", tabs: { soleTitle: "" } })
  })
})
