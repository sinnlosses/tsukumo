// 読み込み中の3本の帯。読み上げには名前だけを伝え、帯は隠す。
// 器の余白や間隔は置く側の className が持つ。

import type { ReactElement } from "react"

import { Skeleton } from "../skeleton/skeleton.tsx"
import styles from "./skeleton-bar-set.module.css"

const BAR_WIDTHS = ["88%", "72%", "80%"] as const

export function SkeletonBarSet(props: {
  readonly className: string
  readonly label: string
}): ReactElement {
  return (
    <div role="status" aria-label={props.label} className={props.className}>
      {BAR_WIDTHS.map((width) => (
        <Skeleton key={width} className={styles["bar"]} style={{ width }}>
          {undefined}
        </Skeleton>
      ))}
    </div>
  )
}
