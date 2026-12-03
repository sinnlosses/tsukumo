// 狭い画面の立ち絵の横の吹き出し。声の1件を、広い画面の帯の行の代わりに描く。
// 尾は吹き出しの CSS の尾だけで、流れの尾（`StreamAim`）は付けない。
// 時刻は名前の行を足さず、吹き出しの下に出す（分からなければ出さない）。

import type { ReactElement } from "react"

import { MapMarkText } from "../../../../../features/architecture-map/map-box-mark.tsx"
import type { ClockStamp } from "../../domain/clock-stamp.ts"
import styles from "./main-view.module.css"

export type PhoneVoiceLine =
  | { readonly kind: "writing" }
  | { readonly kind: "text"; readonly text: string; readonly time: ClockStamp }

const WRITING_TEXT = "…"

export function PhoneVoiceBubble(props: {
  readonly line: PhoneVoiceLine
  /** 留めている行か。押した結果（留める・最新へ戻る）を読み上げに伝える。 */
  readonly pressed: boolean
  readonly onPress: () => void
}): ReactElement {
  const { line } = props
  return (
    <>
      <button
        type="button"
        className={styles["phone-balloon-bubble"]}
        aria-pressed={props.pressed}
        onClick={props.onPress}
      >
        <span className={styles["phone-balloon-text"]}>
          {line.kind === "text" ? <MapMarkText text={line.text} /> : WRITING_TEXT}
        </span>
      </button>
      {line.kind === "text" && line.time.kind === "known" && (
        <time className={styles["phone-balloon-time"]} dateTime={line.time.dateTime}>
          {line.time.text}
        </time>
      )}
    </>
  )
}
