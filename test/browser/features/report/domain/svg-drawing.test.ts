import { describe, expect, it } from "vitest"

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
        width: 30,
        height: 20,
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
    expect(drawing.arrowMarkerId).toBe("report-svg-arrow")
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
            width: 30,
            height: 20,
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
