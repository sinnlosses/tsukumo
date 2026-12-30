// セッションの顔。進み具合と状態を示す輪、キャラクターの画像、左下の番号の札。
// 輪の色は状態だけで決め、キャラクターの差し色を読まない。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { WorkSegmentState } from "../../../../../../shared/session/work-segment.ts"
import { Avatar } from "../../../../ui/avatar/avatar.tsx"
import { CharacterFace } from "../../../character-face.tsx"
import { faceRingOf } from "../../domain/face-ring.ts"
import type { RowStanding } from "../../domain/row-standing.ts"
import toneStyles from "../session-row/room-tone.module.css"
import styles from "./session-face.module.css"

export type SessionFaceProps = {
  readonly status: RowStanding
  /** ワークプランの要素ごとの進み。進みの無い会話では空。 */
  readonly segments: readonly WorkSegmentState[]
  /** 顔の無いパックは `url` を持たない。`alt` は話し手で、キャラクターが届くまで無い。 */
  readonly face: { readonly url?: string; readonly alt?: string }
  readonly number: number
}

export function SessionFace(props: SessionFaceProps): ReactElement {
  const { status, face } = props
  return (
    <span
      className={clsx(toneStyles["room-tone"], styles["session-face"])}
      data-status={status}
      style={{ "--face-ring": faceRingOf(status, props.segments) }}
    >
      <span className={styles.portrait}>
        <CharacterFace
          url={face.url}
          alt={face.alt}
          className={styles["face-image"]}
          blank={face.alt === undefined ? undefined : <Avatar name={face.alt} />}
        />
      </span>
      <span className={styles["face-number"]}>{props.number}</span>
    </span>
  )
}
