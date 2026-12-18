// 会話の画面の印刷で、紙に出すものを示す印。
// 印刷の規則（`CONVERSATION_PRINT_CSS`）が読み、書き出しの写しは紙だけの要素を落とすのに読む。

const PRINT = "data-print"

/** 紙での扱いを示す印。要素の props に広げて付ける。 */
export const printMark = {
  /** 紙そのもの。選んでいるやり取りの最終レポートの節。画面に高々1つ。 */
  paper: { [PRINT]: "paper" },
  /** 紙の頭の1行（依頼の1行目と日時）。`hidden` で描き、印刷でだけ出す。紙の最初の子。 */
  head: { [PRINT]: "head" },
  /** 紙の無い画面の印刷で出す案内の1行。`hidden` で描き、メインビューに常に1つ。 */
  absent: { [PRINT]: "absent" },
  /** Chart の明るい側の画。`hidden` で描き、紙でだけ canvas の代わりに出す。 */
  chartImage: { [PRINT]: "chart-image" },
} as const

/** 紙だけの要素も紙そのものも含め、印のある要素すべてに当たる選択子。 */
export const PRINT_MARKED = `[${PRINT}]`

export function printMarkSelector(mark: { readonly [PRINT]: string }): string {
  return `[${PRINT}="${mark[PRINT]}"]`
}
