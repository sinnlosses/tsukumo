// 狭い画面（760px 以下）の、入力欄の上の立ち絵と、その右の吹き出しの席。
// 広い画面では CSS で消える（`stage/phone-balloon.css`）ので、ここは幅を測らない。
//
// 立ち絵は広い画面と同じ `<Portrait>` で今の表情を描き、押すと広い画面と同じ `press`（いまの一言へ戻る・到着の演出の掛け直し）になる。
// 席の向け先 `faceAt` は使うが、尾には使わない。
// パックの顔（`face`）の丸い1枚は、顔のボタン（`data-phone-face`）で同じ `press` を受ける。
// 素材が無いパックでは常に出し、素材があるパックでは背の低い窓の縮めた段（CSS の条件）でだけ出して立ち絵の箱と入れ替える。
// 吹き出しの中身（声の1件）はメインビューが `PhoneVoiceSeat` の席へ描く。声の1件が無ければ立ち絵（か顔）だけになる。

import type { ReactElement } from "react"

import type { FaceAt } from "../../../../../../shared/character-pack/character-definition.ts"
import type { Expression } from "../../../../../../shared/character-pack/expression.ts"
import type { ItemSeatMap } from "../../../../../../shared/item/item.ts"
import type { CharacterFaceInfo } from "../../../../../domain/character-face.ts"
import type { PortraitImage } from "../../../../../domain/portrait-appearance.ts"
import type { PortraitMotion } from "../../../../../domain/portrait-motion.ts"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Portrait, type PortraitPress } from "../../../../frame/portrait.tsx"
import styles from "./character-view.module.css"
import { PhoneItemSeats } from "./item-seat-list.tsx"
import { PhoneVoiceSeat } from "./phone-voice-seat.tsx"

type PhoneBalloonProps = {
  /** 立ち絵の素材が無いパックは `undefined`（そのときは顔を出す）。 */
  readonly portraitImage?: PortraitImage
  readonly altText: string
  readonly expression: Expression
  readonly motion?: PortraitMotion
  readonly face: CharacterFaceInfo
  readonly seats: ItemSeatMap
  readonly faceAt?: FaceAt
  readonly press: PortraitPress
  /** 立ち絵に重ねる失敗の翳り。 */
  readonly overlay?: ReactElement
}

export function PhoneBalloon(props: PhoneBalloonProps): ReactElement {
  return (
    <div
      className={styles["phone-balloon"]}
      data-phone-with-figure={props.portraitImage === undefined ? undefined : ""}
    >
      {props.portraitImage !== undefined && (
        <div className={styles["phone-balloon-figure"]} data-phone-figure="">
          <Portrait
            url={props.portraitImage.url}
            fallbackUrl={props.portraitImage.fallbackUrl}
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
      <PhoneVoiceSeat />
    </div>
  )
}
