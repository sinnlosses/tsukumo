// 件数の台帳の登録簿と、台帳ファイルの基底値を実数へ下げる規則。

import {
  browserCssTotal,
  marginDeclarationCount,
  rawScaleReferenceCount,
} from "./design-token-count.ts"
import { rawButtonTotal } from "./raw-button-count.ts"
import type { SourceTable } from "./source-table.ts"

export type CountLedger = {
  readonly measure: (table: SourceTable) => number
  /** 実数が基底値と理由行の合計を超えたときに、門のテストが出す直し方。 */
  readonly increasedHint: string
  /** やむを得ず基底値を上回る分。人が理由つきで足す。 */
  readonly raises: readonly { readonly count: number; readonly reason: string }[]
}

export const COUNT_LEDGERS = {
  "raw-scale-reference": {
    measure: (table) => browserCssTotal(table, rawScaleReferenceCount),
    increasedHint: "意味のトークン（--inset-*・--stack-*・--inline-*・--gutter-*）を使う",
    raises: [
      {
        count: 3,
        reason:
          "スライドの枠の内側の余白（16px・20px）と枠の間（32px）。ADR 0159 論点6 の見本の値で、意味のトークンに当たる段が無い（report-notation-slide.css）",
      },
    ],
  },
  "raw-button": {
    measure: rawButtonTotal,
    increasedHint:
      "components/ui/ のラッパー部品を使う。素のまま残すなら docs/research/raw-button-classification.md の D の型に当たるかを見る",
    raises: [
      {
        count: 1,
        reason:
          "ピルの上段のレーンのタブ。Astryx の TabList は ←→ が端で回り込み、移った時点で選べず、字だけの label ではタスク ID の頭を縮めて末尾を残せない（work-strip/lane-tab-list.tsx。ADR 0184 論点 2）",
      },
    ],
  },
  "margin-declaration": {
    measure: (table) => browserCssTotal(table, marginDeclarationCount),
    increasedHint: "部品が外の余白を持たない。親の gap で間を決める",
    raises: [
      {
        count: 1,
        reason:
          "スライドの枠の間（32px）。欄は margin を相殺して積む並びで、親の gap が無い（report-notation-slide.css。ADR 0159 論点6）",
      },
      {
        count: 1,
        reason:
          "仕分けのカードの頭で、登録からの経過だけを右端へ寄せる auto の余白。部品の中の並びで、親の gap は片側だけの余りを作れない（draft-sort-sheet.module.css の .draft-sort-age）",
      },
      {
        count: 1,
        reason:
          "区画の格子のセル・パネルの中で、欄外注の手前の塊に置く下の余白。自前の margin を持つ塊と相殺させるので、親の gap では二重になる（report-notation-body.css）",
      },
      {
        count: 2,
        reason:
          "数の帯（keyFigures）の中で、カードの目標の行が持つ上の余白を打ち消す2件。帯は .report-stats のカードの余白を上書きする側で、親の gap では消せない（report-notation-result.css。ADR 0187）",
      },
      {
        count: 1,
        reason:
          "狭い器の作業の記録で、変えたファイルの開いた中身だけを題の列の分だけ左へ広げる負の余白。親の gap は子を親の枠の外へ出せない（work-record-stages.css。ADR 0187）",
      },
      {
        count: 1,
        reason:
          "仕事のメインビューの上の余白。スクロールする面の内側に置くと、貼り付いたプログレスバーの上に前のレポートの縁が見える。同じ升にサイドシートと地図を重ねるので、親の padding では一緒に下がる（conversation-layout/breakpoint/wide.css。ADR 0185 論点 12）",
      },
    ],
  },
} as const satisfies Record<string, CountLedger>

export type CountLedgerName = keyof typeof COUNT_LEDGERS

export function countLedgerPath(name: CountLedgerName): string {
  return `test/architecture/count-ledger/${name}.json`
}

export function raisedTotal(ledger: CountLedger): number {
  return ledger.raises.reduce((sum, { count }) => sum + count, 0)
}

/** 基底値は実数が減ったときだけ下がり、理由行の分は実数から引いて残す。 */
export function nextFloor(floor: number, actual: number, raised: number): number {
  return Math.min(floor, actual - raised)
}

export function parseFloor(text: string): number {
  const value = Number(text.trim())
  if (text.trim() === "" || !Number.isInteger(value)) {
    throw new Error(`台帳ファイルの中身が整数でない: ${JSON.stringify(text)}`)
  }
  return value
}

export function renderFloor(floor: number): string {
  return `${floor}\n`
}
