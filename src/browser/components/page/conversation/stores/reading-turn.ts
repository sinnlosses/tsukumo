// 読んでいるやり取り。やり取り欄の印・見出しの行・キーの起点・印刷の紙が従う。
// 書くのはメインビューの位置の担当（`usePaperPosition`）と、見出しへ送ったやり取りの列。

import { create } from "zustand"

import { mainViewTurnsOf } from "../../../../stores/main-view-turn.ts"
import { onSessionSwitch } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { useTurnSelection } from "../../../../stores/turn-selection.ts"

export type ReadingTurn = { readonly turnId: number; readonly folded: boolean }

/** 利用者が選んだか、頭へ合わせた1件と、そのときの `scrollTop`。 */
type ChosenTurn = { readonly turnId: number; readonly scrollTop: number }

type ReadingTurnState = {
  readonly reading?: ReadingTurn
  readonly chosen?: ChosenTurn
}

export const useReadingTurnStore = create<ReadingTurnState>()(() => ({}))

onSessionSwitch(() => {
  useReadingTurnStore.setState({ reading: undefined, chosen: undefined })
})

/** @param read 選んだ1件の番号を受けて、位置から読んでいるやり取りを読む */
export function writeReadingTurn(
  read: (chosen: { readonly chosenTurnId?: number }) => ReadingTurn | undefined,
): void {
  const { reading, chosen } = useReadingTurnStore.getState()
  const next = read(chosen === undefined ? {} : { chosenTurnId: chosen.turnId })
  if (next !== undefined && (next.turnId !== reading?.turnId || next.folded !== reading.folded)) {
    useReadingTurnStore.setState({ reading: next })
  }
}

export function chooseReadingTurn(turnId: number, scrollTop: number): void {
  useReadingTurnStore.setState({ chosen: { turnId, scrollTop } })
}

/** 自分で位置を補正した。選んだ1件は保つ。 */
export function followChosenTurn(scrollTop: number): void {
  const { chosen } = useReadingTurnStore.getState()
  if (chosen !== undefined) {
    chooseReadingTurn(chosen.turnId, scrollTop)
  }
}

export function releaseChosenTurn(): void {
  useReadingTurnStore.setState({ chosen: undefined })
}

/** 位置が `scrollTop` から動いていれば、利用者が動かしたとみなして、選んだ1件を外す。 */
export function releaseMovedTurn(scrollTop: number): void {
  const { chosen } = useReadingTurnStore.getState()
  if (chosen !== undefined && chosen.scrollTop !== scrollTop) {
    releaseChosenTurn()
  }
}

/**
 * 読んでいるやり取りの番号と、畳んであるか。
 * 位置から決める前と、並びに無い番号のあいだは、選んでいるやり取り（`useTurnSelection`）。
 */
export function useReadingTurn(): { readonly turnId?: number; readonly folded: boolean } {
  const { activeTurnId } = useTurnSelection()
  const reading = useReadingTurnStore((state) => state.reading)
  const shown = useSession((session) =>
    mainViewTurnsOf(session.state).some((turn) => turn.id === reading?.turnId),
  )
  return reading !== undefined && shown ? reading : { turnId: activeTurnId, folded: false }
}

/** 読んでいるやり取りがこの番号か。印が移るとき、描き直すのは移る前後の2件だけ。 */
export function useIsReadingTurn(turnId: number): boolean {
  const { activeTurnId } = useTurnSelection()
  const read = useReadingTurnStore((state) =>
    state.reading === undefined ? undefined : state.reading.turnId === turnId,
  )
  return read ?? activeTurnId === turnId
}
