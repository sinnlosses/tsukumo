// セッションを終わらせる前の確認の導入文。何が終わるか・途切れるもの・残るものの順に並べる。

import type { ReactElement } from "react"

import styles from "./ending-note.module.css"

export function EndingNote(props: {
  readonly target: string
  /** 途切れるものの注意。空なら出さない。 */
  readonly alert: string
  readonly kept: string
}): ReactElement {
  return (
    <span className={styles["ending-note"]}>
      <span>{props.target}</span>
      {props.alert !== "" && <span className={styles["ending-alert"]}>{props.alert}</span>}
      <span>{props.kept}</span>
    </span>
  )
}
