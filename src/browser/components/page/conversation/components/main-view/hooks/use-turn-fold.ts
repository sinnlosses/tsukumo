// 古い全文を畳む時機。畳み終えた番号の初期値を置き、条件が変わりうる出来事のあと少し待って畳みを促す。

import { useEffectEvent } from "react"

import type { MainViewTurn } from "../../../../../../domain/main-view/main-view-shape.ts"
import { useBeforePaintSync } from "../../../../../../hooks/use-before-paint-sync.ts"
import { useDebouncedCallback } from "../../../../../../hooks/use-debounced-callback.ts"
import { useEventListener } from "../../../../../../hooks/use-event-listener.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { turnIdsBeforeFull } from "../../../domain/full-turn.ts"
import { turnElementOf } from "../../../domain/turn-mark.ts"
import { foldedTurnIdsOf, useFoldedTurns } from "../../../stores/folded-turn.ts"
import type { PaperStage } from "../domain/position-move.ts"
import type { FoldCandidate } from "../domain/turn-fold.ts"
import type { TurnStreamItem } from "../domain/turn-stream.ts"

/** 条件がそろってから畳むまでの待ち。続けてスクロールするあいだは畳まない。 */
const FOLD_WAIT_MS = 150

/**
 * 畳み終えたやり取りの番号を読む。
 * 世代が替わって最初の描画では、並んでいる古い分の全部を畳み終えたものとして置く。
 */
export function useFoldedTurnIds(
  generation: number,
  turns: readonly MainViewTurn[],
): ReadonlySet<number> {
  const folded = useFoldedTurns()

  useBeforePaintSync(() => {
    const { fold, generation: kept } = useFoldedTurns.getState()
    // 世代 0 は、姿がまだ届いていない。
    if (generation !== 0 && kept !== generation) {
      fold(generation, turnIdsBeforeFull(turns.map((turn) => turn.id)))
    }
  }, [generation, turns])

  return foldedTurnIdsOf(
    folded,
    generation,
    turns.map((turn) => turn.id),
  )
}

/**
 * @param onElapsed 待ち終えたときに、畳んでよいものを畳む
 */
export function useTurnFoldWait(
  items: readonly TurnStreamItem[],
  stage: PaperStage,
  onElapsed: () => void,
): void {
  const waiting = waitingTurnIds(items)
  const shape = `${waiting.join()}/${String(items.length)}/${stage}`
  const later = useDebouncedCallback<"fold", undefined>(() => {
    onElapsed()
  }, FOLD_WAIT_MS)

  function arm(): void {
    if (waiting.length > 0) {
      later("fold", undefined)
    }
  }

  const armOnChange = useEffectEvent((_shape: string): void => {
    arm()
  })

  useEventListener(document, "scroll", arm, { capture: true })
  useEventListener(document, "focusout", arm)
  useEventListener(document, "selectionchange", arm)
  useExternalSync(() => {
    armOnChange(shape)
  }, [shape])
}

/** まだ全文の古いやり取りを、描いた面で測る。古い順。 */
export function foldCandidatesOf(
  root: HTMLElement,
  items: readonly TurnStreamItem[],
): readonly FoldCandidate[] {
  const selection = document.getSelection()
  const range =
    selection === null || selection.isCollapsed || selection.rangeCount === 0
      ? undefined
      : selection.getRangeAt(0)
  return waitingTurnIds(items).flatMap((turnId) => {
    const turn = turnElementOf(root, turnId)
    if (turn === undefined) {
      return []
    }
    const { top, bottom } = turn.getBoundingClientRect()
    const held = range?.intersectsNode(turn) === true || turn.contains(document.activeElement)
    return [{ turnId, top, bottom, held }]
  })
}

/** 全文で残す件数より古いのに、まだ全文のやり取り。古い順。 */
function waitingTurnIds(items: readonly TurnStreamItem[]): readonly number[] {
  const older = new Set(turnIdsBeforeFull(items.map(({ turn }) => turn.id)))
  return items
    .filter(({ turn, form }) => form === "full" && older.has(turn.id))
    .map(({ turn }) => turn.id)
}
