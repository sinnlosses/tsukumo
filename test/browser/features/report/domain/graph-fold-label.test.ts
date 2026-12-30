import { describe, expect, it } from "vitest"

import { graphFoldFigure } from "../../../../../src/browser/features/report/domain/graph-fold.ts"
import { chainOf, LONG } from "../../../../fixture/graph-fold-source.ts"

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
