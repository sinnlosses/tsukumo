// 狭い画面の、立ち絵の横の吹き出しの席。中身（声の1件）はメインビューの `VoiceBandPortal` が描く。
// 席はどちらの幅でも DOM にあり、描き先を幅で選ぶのは `VoiceBandPortal` なので、ここは幅を読まない。

import { useRef, type ReactElement } from "react"

import { useMountEffect } from "../../../../../hooks/use-mount-effect.ts"
import { useVoiceBand } from "../../stores/voice-band.ts"
import styles from "./character-view.module.css"

/** 要素を知らせるのは付いたときと外れたときの1回ずつ。知らせ直すと中身が作り直されて出方の動きが掛かり直す。 */
export function PhoneVoiceSeat(): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  const open = useVoiceBand((state) => state.open)
  const close = useVoiceBand((state) => state.close)
  useMountEffect(() => {
    if (ref.current === null) {
      return undefined
    }
    open("balloon", ref.current)
    return () => {
      close("balloon")
    }
  })
  return <div ref={ref} className={styles["phone-balloon-body"]} />
}
