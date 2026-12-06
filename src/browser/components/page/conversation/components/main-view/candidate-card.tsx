// 候補を1枚のカードで出す表示だけの部品。
// welcome/welcome.css の規則が要素の入れ子と順に依存するので、並びを変えると見た目が崩れる。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { CodeSpanPart } from "../../../../../domain/code-span.ts"
import { TaskSummaryText } from "../../../../../features/task-board/task-summary-text.tsx"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { ArrowRightIcon } from "../../../../ui/icon/icon.tsx"
import { Kbd } from "../../../../ui/kbd/kbd.tsx"
import styles from "./main-view.module.css"

const TOP_BADGE = "いちばんのおすすめ"

type CandidateCardProps = {
  readonly head: string
  /** 差し色の枠・「いちばんのおすすめ」・塗りのボタンにする。 */
  readonly top: boolean
  readonly body: readonly CodeSpanPart[]
  readonly reason?: { readonly text: string; readonly faceUrl?: string }
  /** 1 始まり。 */
  readonly numberKey: number
  readonly action: {
    readonly label: string
    readonly ariaLabel: string
    readonly onPress: () => void
  }
}

export function CandidateCard(props: CandidateCardProps): ReactElement {
  const { head, top, body, reason, numberKey, action } = props

  return (
    <div className={clsx(styles["card"], top && styles["card-top"])}>
      <span className={styles["card-head"]}>
        <span className={styles["card-id"]}>{head}</span>
        {top && <span className={styles["card-badge"]}>{TOP_BADGE}</span>}
      </span>
      <span className={styles["card-title"]}>
        <TaskSummaryText parts={body} />
      </span>
      {reason !== undefined && (
        <span className={styles["card-reason"]}>
          <CharacterFace url={reason.faceUrl} alt="" className={styles["card-face"]} />
          <span>{reason.text}</span>
        </span>
      )}
      <span className={styles["card-foot"]}>
        <span className={styles["card-key"]}>
          <Kbd keys={String(numberKey)} />
        </span>
        <Button
          variant={top ? "solid-accent" : "outline"}
          size="secondary"
          pressed="none"
          disabled={false}
          ariaLabel={action.ariaLabel}
          disclosure={{ kind: "none" }}
          className={styles["card-start"]}
          onClick={action.onPress}
        >
          {action.label}
          <ArrowRightIcon />
        </Button>
      </span>
    </div>
  )
}
