// 全文のまま待っている古いやり取りのうち、いま畳んでよいもの。

import type { ReadingBand } from "./reading-anchor.ts"

export type FoldCandidate = {
  readonly turnId: number
  readonly top: number
  readonly bottom: number
  /** フォーカスか選択が中にある。 */
  readonly held: boolean
}

export type FoldPaper = {
  readonly band: ReadingBand
  readonly scrollTop: number
  /** 末尾にいるときのスクロール位置。 */
  readonly lastTop: number
}

/** 位置の端数。読む範囲の端に接しているやり取りは外に出たとみなす。 */
const EDGE_PX = 1

/** `candidates` は古い順。読む範囲の外に出て、フォーカスも選択も無いものを返す。 */
export function foldableTurnIds(
  candidates: readonly FoldCandidate[],
  paper: FoldPaper,
): readonly number[] {
  const { band, scrollTop } = paper
  const chosen = candidates.reduce<{ ids: readonly number[]; lastTop: number }>(
    (picked, { turnId, top, bottom, held }) => {
      if (held) {
        return picked
      }
      if (bottom < band.top + EDGE_PX) {
        return { ...picked, ids: [...picked.ids, turnId] }
      }
      // 下のやり取りが縮んで末尾が今の位置より上に来ると、位置が切り詰められて読んでいる行が動く。
      // 畳んだカードの高さは畳むまで分からないので、全文の高さだけ縮むと見積もる。
      const lastTop = picked.lastTop - (bottom - top)
      return top > band.bottom - EDGE_PX && lastTop >= scrollTop
        ? { ids: [...picked.ids, turnId], lastTop }
        : picked
    },
    { ids: [], lastTop: paper.lastTop },
  )
  return chosen.ids
}
