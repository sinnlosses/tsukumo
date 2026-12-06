// 声の帯。入力欄のすぐ上に吹き出し1件ぶんの高さを取り、メインビューの直近のセリフをそこへ描く。
// 帯はメインビューのスクロール容器の外にあるので、レポートをスクロールしても吹き出しが本文に重ならない。
// 狭い画面では帯の代わりに立ち絵の横の吹き出しの席（`PhoneVoiceSeat`）が器になる。

import { useRef, type ReactElement, type ReactNode } from "react"
import { createPortal } from "react-dom"

import { useMountEffect } from "../../../../../hooks/use-mount-effect.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { useVoiceBand, type VoiceSeat } from "../../stores/voice-band.ts"
import styles from "./voice-band.module.css"

/**
 * レイアウトの差し込み口に置く帯の器。中身は `VoiceBandPortal` が描く。
 * 要素を知らせるのは付いたときと外れたときの1回ずつ。描き直しのたびに知らせ直すと、帯の中身が作り直されて出方の動きが掛かり直す。
 */
export function VoiceBand(): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  const open = useVoiceBand((state) => state.open)
  const close = useVoiceBand((state) => state.close)
  useMountEffect(() => {
    if (ref.current === null) {
      return undefined
    }
    open("band", ref.current)
    return () => {
      close("band")
    }
  })
  return <div ref={ref} className={styles["voice-band"]} data-voice-slot="" />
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
