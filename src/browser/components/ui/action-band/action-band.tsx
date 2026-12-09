// 一覧モードとサイドシートの下端に置く、操作の帯の箱。中身の並びは置く側が渡す。

import type { ReactElement, ReactNode } from "react"

import styles from "./action-band.module.css"

type ActionBandProps = {
  readonly children: ReactNode
}

export function ActionBand(props: ActionBandProps): ReactElement {
  return <div className={styles["action-band"]}>{props.children}</div>
}
