// 手で開いたやり取りの番号。手で閉じるまで開いておく。
// 番号はセッションごとに振るので、姿の世代（`session.generation`）つきで持ち、世代が違えば空として読む。

import { create } from "zustand"

type OpenedTurns = {
  readonly generation: number
  readonly turnIds: ReadonlySet<number>
}

type OpenedTurnsState = OpenedTurns & {
  readonly open: (generation: number, turnId: number) => void
  readonly toggle: (generation: number, turnId: number) => void
}

const NO_TURNS: ReadonlySet<number> = new Set()

export const useOpenedTurns = create<OpenedTurnsState>()((set) => ({
  generation: 0,
  turnIds: NO_TURNS,
  open: (generation, turnId) => {
    set((state) => ({
      generation,
      turnIds: new Set([...openedTurnIdsOf(state, generation), turnId]),
    }))
  },
  toggle: (generation, turnId) => {
    set((state) => {
      const opened = openedTurnIdsOf(state, generation)
      return {
        generation,
        turnIds: opened.has(turnId)
          ? new Set([...opened].filter((id) => id !== turnId))
          : new Set([...opened, turnId]),
      }
    })
  },
}))

export function openedTurnIdsOf(opened: OpenedTurns, generation: number): ReadonlySet<number> {
  return opened.generation === generation ? opened.turnIds : NO_TURNS
}
