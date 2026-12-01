// 狭い画面（760px 以下）の、入力欄の上の立ち絵と最新の1件の吹き出し。
// 広い画面では CSS で消える（`stage/phone-balloon.css`）ので、ここは幅を測らない。
//
// 立ち絵は広い画面と同じ `<Portrait>` で今の表情を描き、押すと広い画面と同じ `press`（いまの一言へ戻る・到着の演出の掛け直し）になる。
// 席の向け先 `faceAt` は使うが、尾には使わない。
// 立ち絵の素材が無いパックのときだけ、パックの顔（`face`）の丸い1枚を出し、顔のボタン（`data-phone-face`）で同じ `press` を受ける。
// 吹き出しを押すとセリフのログが開く。1件も無ければ立ち絵（か顔）だけを出す。
// 時刻は名前の行を足さず、吹き出しの下に出す（分からなければ出さない）。

import type { ReactElement } from "react"

import type { FaceAt } from "../../../../../../shared/character-pack/character-definition.ts"
import type { Expression } from "../../../../../../shared/character-pack/expression.ts"
import type { ItemSeatMap } from "../../../../../../shared/item/item.ts"
import type { CharacterFaceInfo } from "../../../../../domain/character-face.ts"
import type { PortraitMotion } from "../../../../../domain/portrait-motion.ts"
import { MapMarkText } from "../../../../../features/architecture-map/map-box-mark.tsx"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Portrait, type PortraitPress } from "../../../../frame/portrait.tsx"
import styles from "./character-view.module.css"
import type { PhoneBalloonLine } from "./domain/phone-line.ts"
import { PhoneItemSeats } from "./item-seat-list.tsx"

type PhoneBalloonProps = {
  /** 立ち絵の素材が無いパックは `undefined`（そのときは顔を出す）。 */
  readonly portraitUrl?: string
  readonly altText: string
  readonly expression: Expression
  readonly motion?: PortraitMotion
  readonly face: CharacterFaceInfo
  readonly line: PhoneBalloonLine
  readonly seats: ItemSeatMap
  readonly faceAt?: FaceAt
  readonly press: PortraitPress
  /** 立ち絵に重ねる失敗の翳り。 */
  readonly overlay?: ReactElement
  readonly onOpenLog: () => void
}

/** 吹き出しを押すと開くものを読み上げに伝える名前。 */
const OPEN_LOG_LABEL = "セリフのログを開く"

const WRITING_TEXT = "…"

export function PhoneBalloon(props: PhoneBalloonProps): ReactElement {
  const { line } = props
  return (
    <div className={styles["phone-balloon"]}>
      {props.portraitUrl === undefined ? (
        <button
          type="button"
          data-phone-face=""
          className={styles["phone-balloon-face-button"]}
          aria-label={props.press.label}
          onClick={props.press.onPress}
        >
          <CharacterFace
            url={props.face.url}
            alt={props.face.alt}
            className={styles["phone-balloon-face"]}
          />
        </button>
      ) : (
        <div className={styles["phone-balloon-figure"]} data-phone-figure="">
          <Portrait
            url={props.portraitUrl}
            altText={props.altText}
            expression={props.expression}
            motion={props.motion}
            className={styles["phone-balloon-portrait"]}
            press={props.press}
            overlay={props.overlay}
          />
          <PhoneItemSeats seats={props.seats} faceAt={props.faceAt} />
        </div>
      )}
      {line.kind !== "none" && (
        <div className={styles["phone-balloon-body"]}>
          <button
            type="button"
            className={styles["phone-balloon-bubble"]}
            title={OPEN_LOG_LABEL}
            onClick={props.onOpenLog}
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
        </div>
      )}
    </div>
  )
}
