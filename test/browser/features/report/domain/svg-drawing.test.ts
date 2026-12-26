import { describe, expect, it } from "vitest"

import { textWidth } from "../../../../../src/browser/features/report/domain/graph-fold-text.ts"
import { svgDrawingOf } from "../../../../../src/browser/features/report/domain/svg-drawing.ts"

describe("svgDrawingOf", () => {
  const figure = {
    width: 100,
    height: 50,
    legend: [],
    shapes: [
      {
        kind: "rect",
        x: 1,
        y: 2,
        width: 60,
        height: 40,
        label: "架空",
        sub: "説明",
        labelAt: "center",
        tone: "a",
        emphasis: true,
      },
      {
        kind: "line",
        x1: 0,
        y1: 0,
        x2: 10,
        y2: 10,
        label: "",
        arrow: true,
        dashed: true,
        tone: "none",
      },
      { kind: "text", x: 5, y: 6, text: "字", anchor: "start" },
    ],
  } as const

  it("図形は rect → 題の字 → 説明の字、line、text の順に並ぶ", () => {
    const drawing = svgDrawingOf(figure)

    expect(drawing.primitives.map((primitive) => primitive.kind)).toEqual([
      "rect",
      "text",
      "text",
      "line",
      "text",
    ])
    expect(drawing.markers).toEqual([{ id: "report-svg-arrow" }])
  })

  const boxTexts = (label: string, sub: string) =>
    svgDrawingOf({
      width: 640,
      height: 260,
      legend: [],
      shapes: [
        {
          kind: "rect",
          x: 440,
          y: 60,
          width: 160,
          height: 70,
          label,
          sub,
          labelAt: "center",
          tone: "none",
          emphasis: false,
        },
      ],
    }).primitives.flatMap((primitive) => (primitive.kind === "text" ? [primitive] : []))

  it("区切りの無い長い識別子は途中で折り、字を小さくして箱の高さに収める", () => {
    const label = `${"very".repeat(8)}longidentifier_ReportRendererQualityCheck`
    const texts = boxTexts(label, "")

    expect(texts.map((text) => text.text).join("")).toBe(label)
    for (const text of texts) {
      expect(textWidth(text.text, text.fontSize)).toBeLessThanOrEqual(160)
      expect(text.y - text.fontSize / 2).toBeGreaterThanOrEqual(60)
      expect(text.y + text.fontSize / 2).toBeLessThanOrEqual(130)
    }
  })

  it("長い説明は箱の幅で行に分ける", () => {
    const subs = boxTexts("架空", "とても長い副題で箱を超えるかを見る文").filter((text) => text.sub)

    expect(subs.length).toBeGreaterThan(1)
    for (const text of subs) {
      expect(textWidth(text.text, text.fontSize)).toBeLessThanOrEqual(160)
    }
  })

  it("色の目印は a〜e だけを運び、none は持たない", () => {
    const drawing = svgDrawingOf(figure)

    expect(
      drawing.primitives.flatMap((primitive) => ("tone" in primitive ? [primitive.tone] : [])),
    ).toEqual(["a", undefined])
  })

  it("text の揃えを渡し、rect の中央の題は middle、top-left の題は start になる", () => {
    const anchors = (labelAt: "center" | "top-left", anchor: "end" | "start") =>
      svgDrawingOf({
        width: 100,
        height: 50,
        legend: [],
        shapes: [
          {
            kind: "rect",
            x: 0,
            y: 0,
            width: 60,
            height: 40,
            label: "架空",
            sub: "",
            labelAt,
            tone: "none",
            emphasis: false,
          },
          { kind: "text", x: 5, y: 6, text: "字", anchor },
        ],
      }).primitives.flatMap((primitive) => (primitive.kind === "text" ? [primitive.anchor] : []))

    expect(anchors("center", "end")).toEqual(["middle", "end"])
    expect(anchors("top-left", "start")).toEqual(["start", "start"])
  })
})
