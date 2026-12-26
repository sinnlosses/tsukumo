import { uniqueBy } from "remeda"
import { describe, expect, it } from "vitest"

import {
  CONNECTOR_RADIUS,
  EDGE_FONT_SIZE,
  EDGE_LINE_HEIGHT,
  LABEL_FONT_SIZE,
  NOTE_FONT_SIZE,
  type FoldBox,
  type GraphFoldFigure,
} from "../../../../../src/browser/features/report/domain/graph-fold-figure.ts"
import { graphFoldDrawingOf } from "../../../../../src/browser/features/report/domain/graph-fold-html.ts"
import { textWidth } from "../../../../../src/browser/features/report/domain/graph-fold-text.ts"
import { graphFoldFigure } from "../../../../../src/browser/features/report/domain/graph-fold.ts"
import { seededRandom } from "../../../../fixture/seeded-random.ts"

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

const PHASED = [
  "[受け付け]",
  "依頼を受ける",
  "設定を読む",
  "手順を選ぶ",
  "[]",
  "[描画]",
  "準備する",
  "確かめる",
  "描く",
  "[]",
  "[仕上げ]",
  "縮める",
  "書き出す",
  "載せる",
  "[]",
  "依頼を受ける -> 設定を読む: 場所を渡す",
  "設定を読む -> 手順を選ぶ",
  "手順を選ぶ -> 準備する: 呼ぶ",
  "準備する -> 確かめる",
  "確かめる -> 描く",
  "描く -> 縮める",
  "縮める -> 書き出す",
  "書き出す -> 載せる",
].join("\n")

const BRANCHED = [
  "[受け付け]",
  "(依頼を受ける)",
  "設定を読む",
  "描画の手順を選ぶ",
  "[]",
  "[描画]",
  "撮影の準備 | 新しく足す段",
  "{GPU が使える?}",
  "GPU で描く",
  "CPU で描く",
  "[]",
  "[仕上げ]",
  "画像を縮める",
  "PNG を書く",
  "(レポートに載せる)",
  "[]",
  "依頼を受ける -> 設定を読む: 設定の場所を渡す",
  "設定を読む -> 描画の手順を選ぶ: 形式で決める",
  "描画の手順を選ぶ -> 撮影の準備: 手順が呼ぶ",
  "撮影の準備 -> GPU が使える?: 確かめる",
  "GPU が使える? -> GPU で描く: あり",
  "GPU が使える? -> CPU で描く: なし",
  "GPU で描く -> 画像を縮める: 描く",
  "CPU で描く -> 画像を縮める: 描く",
  "画像を縮める -> PNG を書く: 縮める",
  "PNG を書く -> レポートに載せる: 載せる",
].join("\n")

const RETURNING = [
  "(依頼を受ける) -> 計画を立てる",
  "計画を立てる -> 実装する: 段に分ける",
  "実装する -> 検査を回す",
  "検査を回す -> {通った?}",
  "{通った?} -> レビュー: はい",
  "レビュー -> {指摘がある?}",
  "{指摘がある?} -> マージ: ない",
  "マージ -> 振り返り",
  "振り返り -> (完了)",
  "実装する <- {通った?}: いいえ",
  "実装する <- {指摘がある?}: ある",
].join("\n")

function chainOf(length: number): string {
  return Array.from(
    { length: length - 1 },
    (_, index) => `架空の段${String(index)} -> 架空の段${String(index + 1)}`,
  ).join("\n")
}

type Rect = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/** 箱の中央の高さが入る帯の添字。 */
function bandIndexOf(figure: GraphFoldFigure, box: Rect): number {
  const middle = box.y + box.height / 2
  return figure.bands.findIndex((band) => middle >= band.y && middle <= band.y + band.height)
}

function boxNamed(figure: GraphFoldFigure, name: string): FoldBox | undefined {
  return figure.boxes.find((box) => box.lines.join("") === name)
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

  it("帯の中の主経路の隣どうしのエッジは、どれも左の箱の右端から右の箱の左端への水平な線になる", () => {
    const figure = graphFoldFigure(PHASED)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const names = ["依頼を受ける", "設定を読む", "手順を選ぶ", "準備する", "確かめる", "描く"]
    const pairs = names.slice(1).map((name, index) => [names[index] ?? "", name] as const)

    const inBand = pairs.flatMap(([from, to]) => {
      const source = boxNamed(figure, from)
      const target = boxNamed(figure, to)
      return source !== undefined &&
        target !== undefined &&
        bandIndexOf(figure, source) === bandIndexOf(figure, target)
        ? [[source, target] as const]
        : []
    })

    expect(inBand.length).toBeGreaterThan(0)
    for (const [source, target] of inBand) {
      const y = source.y + source.height / 2
      expect(figure.paths.map((path) => path.points)).toContainEqual([
        [source.x + source.width, y],
        [target.x, y],
      ])
    }
  })

  it("群のある図は群ごとに帯になり、帯に1からの番号と群の名前が付く", () => {
    const figure = graphFoldFigure(PHASED)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const bandNameOf = (name: string): string | undefined => {
      const box = boxNamed(figure, name)
      return box === undefined
        ? undefined
        : figure.bands[bandIndexOf(figure, box)]?.nameLines.join("")
    }

    expect(figure.bands.map((band) => [band.number, band.nameLines.join("")])).toEqual([
      [1, "受け付け"],
      [2, "描画"],
      [3, "仕上げ"],
    ])
    expect(
      ["依頼を受ける", "手順を選ぶ", "準備する", "描く", "縮める", "載せる"].map(bandNameOf),
    ).toEqual(["受け付け", "受け付け", "描画", "描画", "仕上げ", "仕上げ"])
  })

  it("群の段が1行に収まらなければ、同じ名前の帯が続く", () => {
    const source = [
      "[甲の群]",
      ...Array.from({ length: 8 }, (_, index) => `架空の甲${String(index)}`),
      "[]",
      "[乙の群]",
      "架空の乙0",
      "架空の乙1",
      "[]",
      ...Array.from({ length: 9 }, (_, index) =>
        index < 7
          ? `架空の甲${String(index)} -> 架空の甲${String(index + 1)}`
          : `${index === 7 ? "架空の甲7" : "架空の乙0"} -> 架空の乙${String(index - 7)}`,
      ),
    ].join("\n")
    const figure = graphFoldFigure(source)
    const names = figure?.bands.map((band) => band.nameLines.join("")) ?? []

    expect(names.filter((name) => name === "甲の群").length).toBeGreaterThanOrEqual(2)
    expect(names.at(-1)).toBe("乙の群")
    expect(figure?.bands.map((band) => band.number)).toEqual(names.map((_, index) => index + 1))
  })

  it.each([7, 10, 13])(
    "群の無い %i 段の図は、帯ごとの段の数が 3〜6 でそろい、帯には番号だけが付く",
    (length) => {
      const figure = graphFoldFigure(chainOf(length))
      expect(figure).toBeDefined()
      if (figure === undefined) return

      const counts = figure.bands.map(
        (_, band) => figure.boxes.filter((box) => bandIndexOf(figure, box) === band).length,
      )
      expect(counts.reduce((sum, count) => sum + count, 0)).toBe(length)
      for (const count of counts) {
        expect(count).toBeGreaterThanOrEqual(3)
        expect(count).toBeLessThanOrEqual(6)
      }
      expect(figure.bands.every((band) => band.nameLines.length === 0)).toBe(true)
    },
  )

  it("帯の切れ目ごとに、送る側の帯の右と受ける側の帯の頭に、切れ目の順の文字の結合子が対で置かれる", () => {
    const figure = graphFoldFigure(PHASED)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const bandOfY = (y: number): number =>
      figure.bands.findIndex((band) => y >= band.y && y <= band.y + band.height)

    expect(figure.connectors.map((connector) => `${connector.letter}:${connector.end}`)).toEqual([
      "A:send",
      "A:receive",
      "B:send",
      "B:receive",
    ])
    for (const [cut, letter] of ["A", "B"].entries()) {
      const send = figure.connectors.find((c) => c.letter === letter && c.end === "send")
      const receive = figure.connectors.find((c) => c.letter === letter && c.end === "receive")
      const sending = figure.boxes.filter((box) => bandIndexOf(figure, box) === cut)
      const receiving = figure.boxes.filter((box) => bandIndexOf(figure, box) === cut + 1)
      expect(bandOfY(send?.y ?? -1)).toBe(cut)
      expect(bandOfY(receive?.y ?? -1)).toBe(cut + 1)
      for (const box of sending) {
        expect(send?.x ?? 0).toBeGreaterThan(box.x + box.width)
      }
      for (const box of receiving) {
        expect(receive?.x ?? Infinity).toBeLessThan(box.x)
      }
    }
  })

  it("切れ目を渡るエッジは結合子の前後の2本の線になり、ラベルは送る側の結合子の下に右端をそろえて置く", () => {
    const figure = graphFoldFigure(PHASED)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const send = figure.connectors.find((c) => c.letter === "A" && c.end === "send")
    const firstBand = figure.bands[0]
    const labeled = figure.paths.find((path) => path.label.join("") === "呼ぶ")

    expect(figure.paths).toHaveLength(8 + 2)
    expect(labeled?.labelAnchor).toBe("end")
    expect(labeled?.labelX).toBe((send?.x ?? 0) + CONNECTOR_RADIUS)
    expect(labeled?.labelY ?? 0).toBeGreaterThan((firstBand?.y ?? 0) + (firstBand?.height ?? 0))
  })

  it.each([
    ["主経路が境目より短い", "A -> B\nB -> C\nC -> D\nD -> E\nB -> X"],
    ["主経路に無いノードどうしのエッジ", "A -> B\nB -> C\nC -> D\nD -> E\nE -> F\nB -> X\nX -> Y"],
    ["戻り道でないエッジの輪", "A -> B\nB -> C\nC -> D\nD -> E\nE -> F\nF -> A"],
    ["主経路の段を飛ばす前向きのエッジ", `${chainOf(6)}\n架空の段1 -> 架空の段3`],
    ["長さの違う分岐の腕", `${chainOf(6)}\n架空の段1 -> X\nX -> 架空の段4`],
    ["同じ列のあいだの分岐と合流", `${chainOf(6)}\n架空の段1 -> X\nY -> 架空の段2`],
    [
      "同じ列で隣り合わない箱どうしの戻り道",
      `${chainOf(6)}\n架空の段1 -> X\n架空の段1 -> Y\n架空の段2 <- Y`,
    ],
    ["戻り先の下に箱が積まれた戻り道", `${chainOf(6)}\n架空の段1 -> X\n架空の段2 <- 架空の段4`],
    ["同じノードへ戻るエッジ", `${chainOf(6)}\n架空の段2 <- 架空の段2`],
    ["どの帯の切り方でも2つ以上の帯をまたぐ戻り道", `${chainOf(19)}\n架空の段0 <- 架空の段18`],
  ])("%sがある図は置かない", (_, source) => {
    expect(graphFoldFigure(source)).toBeUndefined()
  })

  it("主経路のノードを持たない群がある図は置かない", () => {
    const source = `[架空の群]\n脇\n[]\n${chainOf(6)}\n架空の段1 -> 脇`

    expect(graphFoldFigure(source)).toBeUndefined()
  })

  it("帯が1本の群の無い図は、帯に字を出さない", () => {
    const figure = graphFoldFigure(chainOf(6))
    expect(figure).toBeDefined()
    if (figure === undefined) return

    expect(graphFoldDrawingOf(figure).bands.map((band) => band.texts)).toEqual([[]])
  })

  it("同じ分岐から出た行き先は、主経路の行き先と同じ列に書いた順に上から積む", () => {
    const figure = graphFoldFigure("A -> B\nB -> C\nC -> D\nD -> E\nE -> F\nB -> X\nB -> Y")
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const [c, x, y] = ["C", "X", "Y"].map((name) => boxNamed(figure, name))

    expect(x?.x).toBe(c?.x)
    expect(y?.x).toBe(c?.x)
    expect(x?.y ?? 0).toBeGreaterThan((c?.y ?? 0) + (c?.height ?? 0))
    expect(y?.y ?? 0).toBeGreaterThan((x?.y ?? 0) + (x?.height ?? 0))
  })

  it("分岐と合流の行き先は分岐元の次の列に上下に並び、線は図の左の外側を回らない", () => {
    const figure = graphFoldFigure(BRANCHED)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const gpu = boxNamed(figure, "GPU で描く")
    const cpu = boxNamed(figure, "CPU で描く")
    const leftmost = Math.min(
      ...figure.boxes.map((box) => box.x),
      ...figure.connectors.map((connector) => connector.x),
    )

    expect(cpu?.x).toBe(gpu?.x)
    expect(cpu?.y ?? 0).toBeGreaterThan((gpu?.y ?? 0) + (gpu?.height ?? 0))
    for (const path of figure.paths) {
      for (const [x] of path.points) {
        expect(x).toBeGreaterThanOrEqual(leftmost)
      }
    }
  })

  it.each([
    ["分岐と合流", () => BRANCHED],
    ["戻り道が2本", () => RETURNING],
    ["戻り道と積みのある群", () => LONG],
  ])(
    "戻り道でない線は左へ進まず1つの帯の中に収まり、帯のあいだを通って左へ戻る線は戻り道だけ（%s）",
    (_, source) => {
      const figure = graphFoldFigure(source())
      expect(figure).toBeDefined()
      if (figure === undefined) return
      const insideOneBand = (points: readonly (readonly [number, number])[]): boolean =>
        figure.bands.some((band) =>
          points.every(([, y]) => y >= band.y && y <= band.y + band.height),
        )

      for (const path of figure.paths.filter((p) => !p.returns)) {
        expect(insideOneBand(path.points)).toBe(true)
        for (const [index, [x]] of path.points.entries()) {
          expect(x).toBeGreaterThanOrEqual(path.points[index - 1]?.[0] ?? x)
        }
      }
      expect(
        figure.paths.filter((path) => !insideOneBand(path.points)).every((path) => path.returns),
      ).toBe(true)
    },
  )

  it("戻り道は戻り先の帯の下の隙間を横に通って戻り先の箱の下から入り、2本あれば通る高さがずれる", () => {
    const figure = graphFoldFigure(RETURNING)
    expect(figure).toBeDefined()
    if (figure === undefined) return
    const target = boxNamed(figure, "実装する")
    const band = figure.bands[target === undefined ? -1 : bandIndexOf(figure, target)]
    const next = figure.bands[(target === undefined ? -1 : bandIndexOf(figure, target)) + 1]
    const returns = figure.paths.filter((path) => path.returns)

    expect(returns).toHaveLength(2)
    for (const path of returns) {
      const [, track, , end] = path.points
      expect(track?.[1] ?? 0).toBeGreaterThan((band?.y ?? 0) + (band?.height ?? 0))
      expect(track?.[1] ?? Infinity).toBeLessThan(next?.y ?? 0)
      expect(end?.[1]).toBe((target?.y ?? 0) + (target?.height ?? 0))
    }
    expect(new Set(returns.map((path) => path.points[1]?.[1])).size).toBe(2)
  })

  it.each([
    ["分岐と合流", () => BRANCHED],
    ["戻り道が2本", () => RETURNING],
    ["戻り道と積みのある群", () => LONG],
  ])("エッジのラベルは箱に重ならず、viewBox の内側に収まる（%s）", (_, source) => {
    const figure = graphFoldFigure(source())
    expect(figure).toBeDefined()
    if (figure === undefined) return

    for (const path of figure.paths) {
      for (const [index, line] of path.label.entries()) {
        const width = textWidth(line, EDGE_FONT_SIZE)
        const left =
          path.labelAnchor === "start"
            ? path.labelX
            : path.labelAnchor === "end"
              ? path.labelX - width
              : path.labelX - width / 2
        const baseline = path.labelY + index * EDGE_LINE_HEIGHT
        const rect = { x: left, y: baseline - EDGE_FONT_SIZE * 0.8, width, height: EDGE_FONT_SIZE }
        expect(left).toBeGreaterThanOrEqual(0)
        expect(left + width).toBeLessThanOrEqual(figure.width)
        for (const box of figure.boxes) {
          expect(overlaps(rect, box), `${line} と ${box.lines.join("")}`).toBe(false)
        }
      }
    }
  })
})

describe("graphFoldFigure の箱（生成した入力）", () => {
  const random = seededRandom(3558)
  // どれも `Intl.Segmenter` が1語に区切る。
  const words = [
    "確かめる",
    "絞り込み",
    "インターフェース",
    "コミット",
    "組み合わせる",
    "受け付け",
    "設定",
    "描画",
    "検査",
    "手順",
    "アーキテクチャ",
    "パフォーマンス",
    "コンポーネント",
    "ディレクトリ",
  ] as const
  const cases = Array.from({ length: 40 }, () => {
    const mainLength = random.int(6, 11)
    // 主経路より後ろの添字は、分岐の先に積む脇のノード。
    const nodes = Array.from({ length: mainLength + random.int(0, 2) }, (_, index) => {
      const parts = [
        ...Array.from({ length: random.int(1, 2) }, () => random.pick(words)),
        "甲乙丙丁戊己庚辛壬癸子丑寅".charAt(index),
      ]
      return { name: parts.join(""), parts }
    })
    const nameAt = (index: number): string => nodes[index]?.name ?? ""
    const chain = nodes
      .slice(1, mainLength)
      .map(
        (node, index) =>
          `${nameAt(index)} -> ${node.name}${random.pick(["", ": 渡す", ": 設定の場所を渡す"])}`,
      )
    const sides = nodes
      .slice(mainLength)
      .map((node) => `${nameAt(random.int(0, mainLength - 3))} -> ${node.name}`)
    const back = random.int(1, mainLength - 1)
    const returning = `${nameAt(back - 1)} <- ${nameAt(back)}: 戻す`
    return { nodes, source: [...chain, ...sides, returning].join("\n") }
  })

  it("箱は重ならず図の内側にあり、箱の字は語の途中で折れない", () => {
    const placed = cases.flatMap(({ nodes, source }) => {
      const figure = graphFoldFigure(source)
      return figure === undefined ? [] : [{ nodes, source, figure }]
    })
    const broken = placed.filter(({ nodes, figure }) =>
      figure.boxes.some((box, at) => {
        const node = nodes[box.node]
        const boundaries = new Set(
          node?.parts.map((_, index) => node.parts.slice(0, index + 1).join("").length),
        )
        return (
          box.x < 0 ||
          box.y < 0 ||
          box.x + box.width > figure.width ||
          box.y + box.height > figure.height ||
          figure.boxes.slice(at + 1).some((other) => overlaps(box, other)) ||
          box.lines.join("") !== node?.name ||
          box.lines.some((_, line) => !boundaries.has(box.lines.slice(0, line + 1).join("").length))
        )
      }),
    )

    expect(placed.length).toBeGreaterThan(cases.length / 2)
    expect(broken.slice(0, 1).map(({ source }) => source)).toEqual([])
  })
})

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

const WORDS = [
  "(始点) -> 受付: 届く",
  "受付 -> {形は正しい?}: 調べる",
  "{形は正しい?} -> 保存: はい",
  "{形は正しい?} -> 差し戻し: いいえ",
  "受付 <- 差し戻し: 直して再送",
  "保存 -> 外部の API: 写す",
  "保存 -> 監視: 知らせる",
  "監視 -> 記録先: 記録する",
  "保存 -> 古い経路: 消した",
  "保存 -> (終点): 終わる",
].join("\n")

describe("graphFoldFigure の字と辺のラベル", () => {
  it("辺のラベルと分岐の字は語の途中で折れない", () => {
    const figure = graphFoldFigure(WORDS)

    expect(figure).toBeDefined()
    const lines = [
      ...(figure?.paths ?? []).flatMap((path) => path.label),
      ...(figure?.boxes ?? []).flatMap((box) => box.lines),
    ]
    for (const word of ["調べる", "いいえ", "知らせる", "消した", "終わる", "正しい?"]) {
      expect(lines.join("|")).toContain(word)
    }
  })

  it("箱の字は、狭い候補が縮尺で有利な図でも語の途中で折れない", () => {
    const names = [
      "{正しいですか?}",
      "{確かめられましたか?}",
      "組み合わせる",
      "受け付けられた",
      "インターフェース",
    ]
    const chain = [...names, "架空の段0", "架空の段1"]
    const source = chain
      .slice(1)
      .map((name, index) => `${chain[index] ?? ""} -> ${name}`)
      .join("\n")

    const figure = graphFoldFigure(source)

    expect(figure).toBeDefined()
    const lines = (figure?.boxes ?? []).flatMap((box) => box.lines)
    for (const word of [
      "正しいですか?",
      "確かめられましたか?",
      "組み合わせる",
      "受け付けられた",
      "インターフェース",
    ]) {
      expect(lines).toContain(word)
    }
  })

  it("辺のラベルの片が列のあいだの上限に収まらない図は置かない", () => {
    const source = `${chainOf(6)}: インフラストラクチャー`

    expect(graphFoldFigure(source)).toBeUndefined()
  })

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

  it("同じ列の上下をつなぐ戻り道の縦の線の横のラベルは折らず、線の右に1行で置く", () => {
    const figure = graphFoldFigure(LONG)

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
