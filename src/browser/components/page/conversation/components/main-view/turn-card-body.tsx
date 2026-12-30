// 札の本文。やり取り1件ぶんの依頼・流れ・作業の経過・最終レポート・補足を持つ。
// 画面に1つの部品（進み具合のプログレスバー・お伺い・声の帯・`StreamFloat`）は `MainView` が持つ。

import type { ReactElement } from "react"

import type { MainViewTurn } from "../../../../../domain/main-view/main-view-shape.ts"
import { MarkerScopeContext } from "../../../../../features/report/marker-scope.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import type { VoiceSlot } from "./domain/voice-slot.ts"
import styles from "./main-view.module.css"
import { NowLine } from "./now-line.tsx"
import { Turn } from "./turn.tsx"

/**
 * 並びの中の位置。最新のやり取りにだけ従うものは `newest` が持つ。
 * `followed` は立ち絵が従うやり取りか。真にするのは画面に1件まで。
 */
export type TurnPlace = { readonly followed: boolean } & (
  | {
      readonly kind: "newest"
      /** 働くあいだの中身から入れ替えたばかりのレポートか。 */
      readonly freshReport: boolean
      /** 入力欄の上の定位置が出している声。 */
      readonly voice: VoiceSlot
      /** 働くあいだの中身を出しているか。 */
      readonly working: boolean
    }
  | { readonly kind: "past" }
)

export function TurnCardBody(props: {
  readonly turn: MainViewTurn
  readonly place: TurnPlace
  /** 閉じる行が依頼を全部見せているか。流れには出さない。 */
  readonly requestInRow: boolean
}): ReactElement {
  const { turn, place, requestInRow } = props
  const phoneWidth = usePhoneWidth()
  return (
    <div className={styles["turn-card-body"]}>
      <MarkerScopeContext value={`turn-${String(turn.id)}-`}>
        {place.kind === "newest" ? (
          <Turn
            turn={turn}
            newest
            freshReport={place.freshReport}
            voice={place.voice}
            followed={place.followed}
            requestInRow={requestInRow}
          />
        ) : (
          <Turn
            turn={turn}
            newest={false}
            freshReport={false}
            followed={place.followed}
            requestInRow={requestInRow}
          />
        )}
      </MarkerScopeContext>
      {/* 草稿が出たらいまの行を外す。確定で消える行を草稿のあいだも置くと、確定で紙が行の高さだけ跳ねる。 */}
      {phoneWidth && place.kind === "newest" && place.working && turn.drafts.length === 0 && (
        <NowLine />
      )}
    </div>
  )
}
