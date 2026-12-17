import { describe, expect, it } from "vitest"

import {
  EDGE_FONT_SIZE,
  LABEL_FONT_SIZE,
  NOTE_FONT_SIZE,
} from "../../../../../src/browser/features/report/domain/graph-fold-figure.ts"
import { graphFoldDrawingOf } from "../../../../../src/browser/features/report/domain/graph-fold-html.ts"
import { textWidth } from "../../../../../src/browser/features/report/domain/graph-fold-text.ts"
import { graphFoldFigure } from "../../../../../src/browser/features/report/domain/graph-fold.ts"

const LONG = [
  "[甲の群]",
  "入口 | 架空の呼び出しを送る",
  "直し | 直す欄だけ",
  "[]",
  "[乙の群]",
  "検査 | 省いた欄は引き継ぐ",
  "判定 | 関門を上から順に",
  "通過",
  "記録",
  "[]",
  "整形",
  "描画",
  "出口",
  "関所 | 呼ばずに止まろうとしたとき",
  "入口 -> 検査: 渡す",
  "検査 -> 判定: 揃える",
  "判定 -> 通過: 違反なし",
  "通過 -> 記録",
  "記録 -> 整形",
  "整形 -> 描画",
  "描画 -> 出口",
  "直し <- 判定: 違反あり",
  "検査 <- 直し: 呼び直す",
  "入口 <- 関所: 呼び直させる",
].join("\n")

const IDENTIFIERS = [
  "[Server]",
  "configSchemaSchema | .optional().catch(undefined)",
  "sectionsOf | WorkflowSettingSectionHeading",
  "foldConfig | available.sections",
  "[]",
  "[Browser]",
  "useWorkflowSetting | view.sections.flatMap((section) => section.fields)",
  "isWorkflowFieldInUse | textDrafts.get(key)",
  "ScreenNavSettingsWorkflowFace",
  "[]",
  "configSchemaSchema -> sectionsOf: validatedEntries",
  "sectionsOf -> foldConfig: WorkflowSettingSection[]",
  "foldConfig -> useWorkflowSetting: oRPC workflowSetting.read",
  "useWorkflowSetting -> isWorkflowFieldInUse",
  "isWorkflowFieldInUse -> ScreenNavSettingsWorkflowFace: folded | rows",
].join("\n")

type Rect = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

describe("graphFoldFigure", () => {
  it("主経路の長い図の箱は互いに重ならず、どれも viewBox の内側に収まる", () => {
    const figure = graphFoldFigure(LONG)

    expect(figure).toBeDefined()
    const boxes = figure?.boxes ?? []
    expect(boxes).toHaveLength(10)
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(figure?.width ?? 0)
      expect(box.y + box.height).toBeLessThanOrEqual(figure?.height ?? 0)
      for (const other of boxes.slice(index + 1)) {
        expect(overlaps(box, other)).toBe(false)
      }
    }
  })

  it.each([
    ["構成の素材", LONG],
    [
      "名前の長い12ノードの一本道",
      Array.from(
        { length: 11 },
        (_, index) =>
          `架空のとても長い名前のノード${String(index)} -> 架空のとても長い名前のノード${String(index + 1)}: 架空の長いエッジの語`,
      ).join("\n"),
    ],
  ])("行の幅は viewBox の幅の上限 1000 を超えない（%s）", (_, source) => {
    const figure = graphFoldFigure(source)

    expect(figure).toBeDefined()
    expect(figure?.width ?? Infinity).toBeLessThanOrEqual(1000)
    for (const box of figure?.boxes ?? []) {
      expect(box.x + box.width).toBeLessThanOrEqual(1000)
    }
  })

  it("空白の無い長い識別子でも、ノードの字は箱の内側に、エッジの札は viewBox の内側に収まる", () => {
    const figure = graphFoldFigure(IDENTIFIERS)

    expect(figure).toBeDefined()
    for (const box of figure?.boxes ?? []) {
      for (const line of box.lines) {
        expect(textWidth(line, LABEL_FONT_SIZE)).toBeLessThanOrEqual(box.width)
      }
      for (const line of box.notes) {
        expect(textWidth(line, NOTE_FONT_SIZE)).toBeLessThanOrEqual(box.width)
      }
    }
    for (const path of figure?.paths ?? []) {
      for (const line of path.label) {
        const width = textWidth(line, EDGE_FONT_SIZE)
        const left =
          path.labelAnchor === "start"
            ? path.labelX
            : path.labelAnchor === "end"
              ? path.labelX - width
              : path.labelX - width / 2
        expect(left).toBeGreaterThanOrEqual(0)
        expect(left + width).toBeLessThanOrEqual(figure?.width ?? 0)
      }
    }
  })

  it("行を折り返し、縦横比は 3:1 の内側になる", () => {
    const figure = graphFoldFigure(LONG)
    const rows = new Set(figure?.boxes.map(({ y }) => y))

    expect(rows.size).toBeGreaterThan(1)
    expect((figure?.width ?? 0) / (figure?.height ?? 1)).toBeLessThanOrEqual(3)
  })

  it("エッジはどれも1本の折れ線になり、戻り道の印を引き継ぐ", () => {
    const figure = graphFoldFigure(LONG)

    expect(figure?.paths).toHaveLength(10)
    expect(figure?.paths.filter(({ returns }) => returns)).toHaveLength(3)
  })

  it("群の囲みは群の外の箱に掛からず、題は群ごとに1つだけ", () => {
    const figure = graphFoldFigure(LONG)
    const members = new Set([0, 1, 2, 3, 4, 5])
    const outside = figure?.boxes.filter(({ node }) => !members.has(node)) ?? []

    for (const frame of figure?.frames ?? []) {
      for (const box of outside) {
        expect(overlaps(frame, box)).toBe(false)
      }
    }
    expect(figure?.frames.filter(({ title }) => title !== "").map(({ title }) => title)).toEqual([
      "甲の群",
      "乙の群",
    ])
  })

  it.each([
    ["主経路が境目より短い", "A -> B\nB -> C\nC -> D\nD -> E\nB -> X"],
    ["主経路に無いノードどうしのエッジ", "A -> B\nB -> C\nC -> D\nD -> E\nE -> F\nB -> X\nX -> Y"],
    ["戻り道でないエッジの輪", "A -> B\nB -> C\nC -> D\nD -> E\nE -> F\nF -> A"],
    ["同じノードの上の取り合い", "A -> B\nB -> C\nC -> D\nD -> E\nE -> F\nB -> X\nB -> Y"],
  ])("%s図は置かない", (_, source) => {
    expect(graphFoldFigure(source)).toBeUndefined()
  })
})

describe("graphFoldDrawingOf", () => {
  it("戻り道は破線、目印の無い群は地の色の番号を順に持ち、ノードの説明は弱い色の字になる", () => {
    const figure = graphFoldFigure(LONG)

    expect(figure).toBeDefined()
    if (figure === undefined) return
    const drawing = graphFoldDrawingOf(figure)

    expect(drawing.paths.filter((path) => path.returns).map((path) => path.dashed)).toEqual([
      true,
      true,
      true,
    ])
    const looks = drawing.frames.map((frame) => frame.look)
    expect(looks).toContainEqual({ kind: "ground", ground: 1 })
    expect(looks).toContainEqual({ kind: "ground", ground: 2 })
    expect(
      drawing.boxes.flatMap((box) => box.texts).find((text) => text.text === "架空の呼び出しを送る")
        ?.sub,
    ).toBe(true)
  })
})

const CONFLICT = [
  "並び替えの枝",
  "list-view.tsx の衝突",
  "並び替えのあとに絞り込み",
  "単体テスト・E2E・tw verify",
  "レビュー役の読み直し",
  "main へマージ d4e5f6a",
  "main の 3 コミット",
  "並び替えの枝 -> list-view.tsx の衝突: キー操作の並び替え",
  "list-view.tsx の衝突 -> 並び替えのあとに絞り込み: 両方を残す",
  "並び替えのあとに絞り込み -> 単体テスト・E2E・tw verify: 全件成功",
  "単体テスト・E2E・tw verify -> レビュー役の読み直し: 指摘なし",
  "レビュー役の読み直し -> main へマージ d4e5f6a",
  "main の 3 コミット -> list-view.tsx の衝突: 別の枝の絞り込み",
].join("\n")

describe("graphFoldFigure の字と辺のラベル", () => {
  it("節点の名前は語の途中で折れず、折れた行は語の境目で終わる", () => {
    const figure = graphFoldFigure(CONFLICT)

    expect(figure).toBeDefined()
    for (const box of figure?.boxes ?? []) {
      const joined = box.lines.join("|")
      for (const word of ["コミット", "読み直し", "単体テスト", "E2E", "verify", "絞り込み"]) {
        expect(joined).not.toMatch(new RegExp(`${word.slice(0, 1)}\\|${word.slice(1)}`, "u"))
      }
      for (const line of box.lines.slice(1)) {
        expect(line).not.toMatch(/^[のをはがにでとも・]/u)
      }
    }
  })

  it("縦の線の横のラベルは折らず、線の右に1行で置く", () => {
    const figure = graphFoldFigure(CONFLICT)

    const vertical = (figure?.paths ?? []).find(
      (path) => path.points.length === 2 && path.points[0]?.[0] === path.points[1]?.[0],
    )
    expect(vertical).toBeDefined()
    for (const path of figure?.paths ?? []) {
      const [from, to] = path.points
      if (path.points.length === 2 && from?.[0] === to?.[0]) {
        expect(path.label.length).toBeLessThanOrEqual(1)
        expect(path.labelAnchor).toBe("start")
        expect(path.labelX).toBeGreaterThan(from?.[0] ?? 0)
      }
    }
  })
})
