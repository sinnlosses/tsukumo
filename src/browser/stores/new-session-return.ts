// 新しいセッションから前のセッションへ戻る帯の元と、新しいセッションを始める唯一の口。
// 前のセッションと件数はこのタブだけが持ち、サーバには送らない（読み込み直すと消える）。
// 帯は店の値と姿から導くので、依頼が記録に入る・別のセッションへ切り替える（次の hello が届く）だけで消える。

import { create } from "zustand"

import type { SessionId } from "../../shared/session/session-id.ts"
import type { SessionState } from "../../shared/session/session-state.ts"
import { onSessionSwitch } from "./session-overview.ts"
import { useSession } from "./session.ts"

type NewSessionReturn = {
  readonly from: SessionId
  /** 押した時点の、集計期間から外したターンの数と記録の依頼の数の和。1 以上のときだけ書く。 */
  readonly exchangeCount: number
  /** 押した時点の `useSession` の `generation`。起こし直しの `hello` でちょうど1つ進んだ姿のあいだだけ帯を出す。 */
  readonly generation: number
  /** 帯の口が出たときにフォーカスを移すか。移したら落とす。 */
  readonly focus: boolean
}

type NewSessionReturnState = {
  readonly started?: NewSessionReturn
  readonly dismiss: () => void
  readonly focusTaken: () => void
}

/** 入力欄の上の帯に出す戻る帯。 */
export type NewSessionReturnBand =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly from: SessionId
      readonly exchangeCount: number
      readonly focus: boolean
    }

export const useNewSessionReturn = create<NewSessionReturnState>()((set) => ({
  dismiss: () => {
    set({ started: undefined })
  },
  focusTaken: () => {
    set((state) =>
      state.started === undefined ? state : { started: { ...state.started, focus: false } },
    )
  },
}))

onSessionSwitch(() => {
  useNewSessionReturn.getState().dismiss()
})

/**
 * 新しいセッションを始める。いまのセッションの ID が分かっていてやり取りがあれば、戻る先として店に書いてから始める。
 * `focusBand` は帯の口へフォーカスを移すかで、入力欄の道具の行の「＋ 新規」から始めたときだけ真。
 */
export function startNewSession(entry: { readonly focusBand: boolean }): void {
  const { state, generation, dispatch } = useSession.getState()
  const exchangeCount = exchangeCountOf(state)
  useNewSessionReturn.setState({
    started:
      state.session.kind === "starting" || exchangeCount === 0
        ? undefined
        : { from: state.session.sessionId, exchangeCount, generation, focus: entry.focusBand },
  })
  void dispatch.session.startNewSession()
}

/** 戻る帯を出すか。押した時点よりちょうど1つ進んだ姿で、依頼をまだ送っていないあいだだけ出す。 */
export function useNewSessionReturnBand(): NewSessionReturnBand {
  const started = useNewSessionReturn((state) => state.started)
  const generation = useSession((session) => session.generation)
  const requested = useSession((session) =>
    session.state.records.some((record) => record.kind === "request"),
  )
  if (started === undefined || generation !== started.generation + 1 || requested) {
    return { kind: "none" }
  }
  return {
    kind: "shown",
    from: started.from,
    exchangeCount: started.exchangeCount,
    focus: started.focus,
  }
}

function exchangeCountOf(state: SessionState): number {
  return state.droppedTurnCount + state.records.filter((record) => record.kind === "request").length
}
