// 声の帯。入力欄のすぐ上に吹き出し1件ぶんの高さを取り、メインビューの直近のセリフをそこへ描く。
// 帯はメインビューのスクロール容器の外にあるので、レポートをスクロールしても吹き出しが本文に重ならない。
// 狭い画面では帯の代わりに立ち絵の横の吹き出しの席（`PhoneVoiceSeat`）が器になる。

import { useRef, type ReactElement, type ReactNode } from "react"
import { createPortal } from "react-dom"

import { useBeforePaintSync } from "../../../../../hooks/use-before-paint-sync.ts"
import { useMountEffect } from "../../../../../hooks/use-mount-effect.ts"
import { useResizeObservedRef } from "../../../../../hooks/use-observed-ref.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { useTurnSelection } from "../../../../../stores/turn-selection.ts"
import { useShownSession } from "../../hooks/use-shown-session.ts"
import { useVoiceBand, type VoiceSeat } from "../../stores/voice-band.ts"
import { heldBandHeightAfter, NOT_HELD, type HeldBandHeight } from "./domain/held-band-height.ts"
import styles from "./voice-band.module.css"

/** 帯が保つ高さを書く CSS 変数（`voice-band.module.css` が読む）。 */
const HELD_HEIGHT_PROPERTY = "--voice-band-held"

/**
 * レイアウトの差し込み口に置く帯の器。中身は `VoiceBandPortal` が描く。
 * 要素を知らせるのは付いたときと外れたときの1回ずつ。描き直しのたびに知らせ直すと、帯の中身が作り直されて出方の動きが掛かり直す。
 * 帯の高さを測り、同じやり取りの作業中は最も高かった高さを保たせる（`heldBandHeightAfter`）。
 * 保った高さは帯の最低の高さになるので、測った高さは中身が伸びたときだけ増え、縮んでも保った高さのまま。
 */
export function VoiceBand(): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  const open = useVoiceBand((state) => state.open)
  const close = useVoiceBand((state) => state.close)
  const { newestTurnId } = useTurnSelection()
  const running = useShownSession((state) => state.turn.kind === "running")
  const runningTurnId = running ? newestTurnId : undefined
  const runningTurnIdRef = useRef(runningTurnId)
  const heldRef = useRef<HeldBandHeight>(NOT_HELD)

  function hold(band: HTMLElement): void {
    heldRef.current = heldBandHeightAfter(
      heldRef.current,
      band.offsetHeight,
      runningTurnIdRef.current,
    )
    if (heldRef.current === NOT_HELD) {
      band.style.removeProperty(HELD_HEIGHT_PROPERTY)
    } else {
      band.style.setProperty(HELD_HEIGHT_PROPERTY, `${String(heldRef.current.px)}px`)
    }
  }

  // 作業中のやり取りが替わったら（始まった・終わった・次へ移った）、保った高さを外して中身の高さから測り直す。
  // 描画の前に外す。描画のあとだと、レポートへ替わった最初の1枚だけ帯が保った高さのまま出て、メインビューが跳ねる。
  useBeforePaintSync(() => {
    runningTurnIdRef.current = runningTurnId
    const band = ref.current
    if (band !== null && heldRef.current.turnId !== runningTurnId) {
      band.style.removeProperty(HELD_HEIGHT_PROPERTY)
      hold(band)
    }
  }, [runningTurnId])

  useMountEffect(() => {
    if (ref.current === null) {
      return undefined
    }
    open("band", ref.current)
    return () => {
      close("band")
    }
  })
  const observe = useResizeObservedRef<HTMLDivElement>(hold, (band) => {
    band.style.removeProperty(HELD_HEIGHT_PROPERTY)
  })
  return (
    <div
      ref={(element) => {
        ref.current = element
        return observe(element)
      }}
      className={styles["voice-band"]}
      data-voice-slot=""
    />
  )
}

/**
 * 幅に合う席（広い画面は帯、狭い画面は吹き出しの席）があれば、子をその席の中へ描く。
 * 両方の席がどちらの幅でも DOM にあるので、描き先を幅で1つに選ぶのはここだけ。席が無い（雑談）ときは何も描かない。
 */
export function VoiceBandPortal(props: {
  readonly children: (seat: VoiceSeat) => ReactNode
}): ReactNode {
  const seat: VoiceSeat = usePhoneWidth() ? "balloon" : "band"
  const element = useVoiceBand((state) => state.seats[seat])
  return element === undefined ? undefined : createPortal(props.children(seat), element)
}
