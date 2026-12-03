// 声の1件を描く器の要素。広い画面は入力欄のすぐ上の帯、狭い画面は立ち絵の横の吹き出しの席。
// 器はレイアウトとキャラビューに置かれ、メインビューが直近のセリフ1件をその中へ描く（置き場が離れているので store を挟む）。
// 席ごとに書き手が1つなので、鍵を分けて書き手どうしが互いの要素を消さないようにする。

import { omit } from "remeda"
import { create } from "zustand"

export type VoiceSeat = "band" | "balloon"

type VoiceBandState = {
  readonly seats: { readonly band?: HTMLElement; readonly balloon?: HTMLElement }
  readonly open: (seat: VoiceSeat, element: HTMLElement) => void
  readonly close: (seat: VoiceSeat) => void
}

export const useVoiceBand = create<VoiceBandState>()((set) => ({
  seats: {},
  open: (seat, element) => {
    set((state) => ({ seats: { ...state.seats, [seat]: element } }))
  },
  close: (seat) => {
    set((state) => ({ seats: omit(state.seats, [seat]) }))
  },
}))
