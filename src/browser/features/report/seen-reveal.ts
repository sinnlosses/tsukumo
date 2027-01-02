// 「見えた」を交差の外から立てる口。書き出しが、画面外で未描画の図を描かせてから写すために使う。

/** 見える範囲の手前で描き始める余白（px）。 */
export const SEEN_MARGIN_PX = 200

const revealers = new Map<Element, () => void>()

export function registerRevealer(element: Element, reveal: () => void): () => void {
  revealers.set(element, reveal)
  return () => {
    revealers.delete(element)
  }
}

/** `root` の中で描画を待っている（`data-pending="unseen"`）要素だけを「見えた」にする。 */
export function revealUnseen(root: Element): void {
  for (const [element, reveal] of revealers) {
    if (root.contains(element) && element.matches('[data-pending="unseen"]')) {
      reveal()
    }
  }
}
