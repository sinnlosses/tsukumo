// 候補を1枚のカードで出す表示だけの部品。
// welcome/welcome.css の規則が要素の入れ子と順に依存するので、並びを変えると見た目が崩れる。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { CodeSpanPart } from "../../../../../domain/code-span.ts"
import { TaskSummaryText } from "../../../../../features/task-board/task-summary-text.tsx"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button, type ButtonProps } from "../../../../ui/button/button.tsx"
import { ArrowRightIcon } from "../../../../ui/icon/icon.tsx"
import { Kbd } from "../../../../ui/kbd/kbd.tsx"
import styles from "./main-view.module.css"

const TOP_BADGE = "いちばんのおすすめ"

type CandidateCardProps = {
  readonly head: string
  /** `id` はタスクの ID を等幅で、`kind` は種類の語を本文の書体で出す。 */
  readonly headFace: "id" | "kind"
  /** 差し色の枠・「いちばんのおすすめ」・塗りのボタンにする。 */
  readonly top: boolean
  /** ✓ と差し色の枠を付ける（押すと入る文が下書きに入っているとき）。 */
  readonly held: boolean
  readonly body: readonly CodeSpanPart[]
  /** 本文の下の添え書き。改行をそのまま描く。 */
  readonly note?: readonly CodeSpanPart[]
  readonly reason?: { readonly text: string; readonly faceUrl?: string }
  /** 1 始まり。 */
  readonly numberKey: number
  readonly action: CandidateCardAction
}

export type CandidateCardAction = {
  readonly label: string
  readonly ariaLabel: string
  readonly disclosure: Extract<ButtonProps["disclosure"], { readonly kind: "none" | "expander" }>
  /** 押せないときの理由。ボタンの `title` に出す。 */
  readonly blockedReason?: string
  readonly onPress: () => void
}

export function CandidateCard(props: CandidateCardProps): ReactElement {
  const { head, top, body, note, reason, numberKey, action } = props

  return (
    <div
      className={clsx(styles["card"], top && styles["card-top"], props.held && styles["card-held"])}
    >
      <span className={styles["card-head"]}>
        {props.held && (
          <span className={styles["card-held-mark"]} aria-hidden="true">
            ✓
          </span>
        )}
        <span className={props.headFace === "id" ? styles["card-id"] : styles["card-kind"]}>
          {head}
        </span>
        {top && <span className={styles["card-badge"]}>{TOP_BADGE}</span>}
      </span>
      <span className={styles["card-title"]}>
        <TaskSummaryText parts={body} />
      </span>
      {note !== undefined && (
        <span className={styles["card-note"]}>
          <TaskSummaryText parts={note} />
        </span>
      )}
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
          variant={top ? "primary" : "secondary"}
          size="secondary"
          pressed="none"
          disabled={action.blockedReason !== undefined}
          ariaLabel={action.ariaLabel}
          disclosure={action.disclosure}
          {...(action.blockedReason === undefined ? {} : { title: action.blockedReason })}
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
