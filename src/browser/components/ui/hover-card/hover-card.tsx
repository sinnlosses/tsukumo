// ホバーかフォーカスで、口になる要素のそばに「何の札か」の淡い1行と本文の札を出す部品。中身は Astryx の `HoverCard`。
// 札は最上層に出るので、口がスクロールの器の端にあっても切れず、ビューポートに収まる側へ出る。
// 出るまでと消えるまでの遅さは Astryx の既定に任せる。タップは口の動作になり、札は出ない（口が `role="button"` のとき）。

import { HoverCard as AstryxHoverCard } from "@astryxdesign/core/HoverCard"
import type { ReactElement, ReactNode } from "react"

import styles from "./hover-card.module.css"

export type HoverCardProps = {
  /** 札の頭の淡い1行。何の札かを言う。 */
  readonly kind: string
  /** 札の本文。押せない字だけにする。 */
  readonly text: string
  /** 口から見てどちらに出すか。 */
  readonly placement: "above" | "below"
  /** 口になる要素。 */
  readonly children: ReactNode
}

export function HoverCard(props: HoverCardProps): ReactElement {
  return (
    <AstryxHoverCard
      placement={props.placement}
      alignment="start"
      className={styles["hover-card"]}
      content={
        <>
          <span className={styles["hover-card-kind"]}>{props.kind}</span>
          {props.text}
        </>
      }
    >
      {props.children}
    </AstryxHoverCard>
  )
}
