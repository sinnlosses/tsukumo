import { uniqueBy } from "remeda"
import { describe, expect, it } from "vitest"

import { NOTE_FONT_SIZE } from "../../../../../src/browser/features/report/domain/graph-fold-figure.ts"
import { graphFoldDrawingOf } from "../../../../../src/browser/features/report/domain/graph-fold-html.ts"
import { graphFoldFigure } from "../../../../../src/browser/features/report/domain/graph-fold.ts"
import { LONG, PHASED } from "../../../../fixture/graph-fold-source.ts"

describe("graphFoldDrawingOf", () => {
  it("戻り道は破線、目印の無い群は地の色の番号を順に持ち、ノードの説明は弱い色の字になる", () => {
    const figure = graphFoldFigure(LONG)

    expect(figure).toBeDefined()
    if (figure === undefined) return
    const drawing = graphFoldDrawingOf(figure)

    expect(drawing.paths.filter((path) => path.returns).map((path) => path.dash)).toEqual([
      "10 4 2 4",
      "10 4 2 4",
      "10 4 2 4",
    ])
    expect(
      uniqueBy(drawing.bands, (band) => JSON.stringify(band.look)).map((band) => band.look),
    ).toEqual([{ kind: "ground", ground: 1 }, { kind: "ground", ground: 2 }, { kind: "plain" }])
    const noteLines = drawing.boxes
      .flatMap((box) => box.texts)
      .filter((text) => text.fontSize === NOTE_FONT_SIZE)
    expect(noteLines.map((text) => text.text).join("")).toContain("架空の呼び出しを送る")
    expect(noteLines.every((text) => text.sub)).toBe(true)
  })

  it("帯の面は番号、続けて群の名前の字を持ち、結合子は切れ目ごとに同じ文字の丸が対で出る", () => {
    const figure = graphFoldFigure(PHASED)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const drawing = graphFoldDrawingOf(figure)

    expect(drawing.bands.map((band) => band.texts.map((text) => text.text))).toEqual([
      ["1", "受け付け"],
      ["2", "描画"],
      ["3", "仕上げ"],
    ])
    expect(drawing.connectors.map((connector) => connector.letter.text)).toEqual([
      "A",
      "A",
      "B",
      "B",
    ])
  })
})
