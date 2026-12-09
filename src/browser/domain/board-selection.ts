// 一覧モードで選んでいる行と、その移り方。行は `key`（タスクの番号・記憶の名前）で指す。

/**
 * 選んでいる行。
 * - `first`: まだ行を決めていない。一覧の先頭を出す
 * - `row`: 一覧で選んだ・名指して開いた・パンくずで戻った行。`pinned` なら絞り込み・検索の外でも一覧に一時的に出す
 * - `jumped`: 本文のリンクなどで飛んだ先。一覧に一時的に出し、`previousKey` がパンくずの「戻る」先（直前の1つだけ）
 */
export type BoardChosen =
  | { readonly kind: "first" }
  | { readonly kind: "row"; readonly key: string; readonly pinned: boolean }
  | { readonly kind: "jumped"; readonly key: string; readonly previousKey: string }

/** 選択の移り方に渡す、いま一覧で選ばれて出ている行（行が0件なら `none`）。 */
export type BoardShownRow =
  | { readonly kind: "none" }
  | { readonly kind: "row"; readonly key: string }

/** 開くよう頼まれたときの選択。行を名指して開くなら、絞り込み・検索の外でも一覧にその行を出す。 */
export function chosenOnOpen(namedKey?: string): BoardChosen {
  return namedKey === undefined ? { kind: "first" } : { kind: "row", key: namedKey, pinned: true }
}

/** 一覧で行を直に選ぶ（クリック・↑↓）。一時的に出していた行は引っ込む。 */
export function chosenRow(key: string): BoardChosen {
  return { kind: "row", key, pinned: false }
}

/** `shownKey` の行から `key` へ飛ぶ。 */
export function chosenJump(key: string, shownKey: string): BoardChosen {
  return { kind: "jumped", key, previousKey: shownKey }
}

/** パンくずの「戻る」・Alt+←。飛ぶ前の行へ、絞り込み・検索の外でも一覧に出したまま戻る。 */
export function chosenBack(jumped: Extract<BoardChosen, { readonly kind: "jumped" }>): BoardChosen {
  return { kind: "row", key: jumped.previousKey, pinned: true }
}

export function isChosen(chosen: BoardChosen, key: string): boolean {
  return chosen.kind !== "first" && chosen.key === key
}

/** 絞り込み・検索に当たらなくても一覧に一時的に出す行か。 */
export function isPinned(chosen: BoardChosen, key: string): boolean {
  return (
    isChosen(chosen, key) && (chosen.kind === "jumped" || (chosen.kind === "row" && chosen.pinned))
  )
}

/**
 * 一覧を絞り直す前に、選択を出ている行へ寄せる。選んでいた行が消えて名指しが無いときと同じ行へ
 * 落ちていたなら、絞り込みを緩めても元の行へは戻らず落ちた先の行のまま。行が0件のあいだは元の選択を持ち続ける。
 */
export function settledOn(chosen: BoardChosen, shown: BoardShownRow): BoardChosen {
  if (shown.kind === "none" || isChosen(chosen, shown.key)) {
    return chosen
  }
  return chosenRow(shown.key)
}
