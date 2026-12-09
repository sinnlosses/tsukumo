// 記憶の概要の行・記憶の面・記憶の一覧モードの行の DOM の id。
// 行は `aria-controls` で面を指し、面は閉じたときに行へフォーカスを戻す。

/** 行のボタンの DOM の id（探す欄の `aria-activedescendant` も指す）。名前の空白などは符号化する。 */
export function autoMemoryRowDomId(fileName: string): string {
  return `auto-memory-row-${encodeURIComponent(fileName)}`
}

/** 記憶の一覧モードの表の行（`role="option"`）の DOM の id（検索欄の `aria-activedescendant` も指す）。 */
export function autoMemoryOptionDomId(fileName: string): string {
  return `auto-memory-option-${encodeURIComponent(fileName)}`
}

/** 記憶の面の `<aside>` の DOM の id。会話の画面に1つだけ置く。 */
export const AUTO_MEMORY_SHEET_DOM_ID = "auto-memory-sheet"
