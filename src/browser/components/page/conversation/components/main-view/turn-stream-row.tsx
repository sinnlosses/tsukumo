// 並んだやり取りの1件。全文・畳んだカード・閉じる行のある全文を描き分ける。

import type { ReactElement } from "react"

import type { MainViewRequest } from "../../../../../domain/main-view/main-view-shape.ts"
import { TURN_ATTRIBUTE } from "../../domain/turn-mark.ts"
import type { TurnSpan } from "./domain/turn-span.ts"
import type { TurnStreamItem } from "./domain/turn-stream.ts"
import { FoldedTurnCard } from "./folded-turn-card.tsx"
import { useClamped } from "./hooks/use-clamped.ts"
import styles from "./main-view.module.css"
import { TurnCardBody, type TurnPlace } from "./turn-card-body.tsx"

export function TurnStreamRow(props: {
  readonly item: TurnStreamItem
  readonly place: TurnPlace
  readonly span: TurnSpan
  readonly onToggle: (turnId: number) => void
}): ReactElement {
  const { turn, form } = props.item
  const { ref: requestRef, clamped } = useClamped<HTMLSpanElement>(0)
  return (
    <div
      className={styles["turn-stream-row"]}
      data-turn-form={form}
      {...{ [TURN_ATTRIBUTE]: String(turn.id) }}
    >
      {form !== "full" && (
        <FoldedTurnCard
          turn={turn}
          opened={form === "opened"}
          span={props.span}
          requestRef={requestRef}
          onToggle={props.onToggle}
        />
      )}
      {form !== "folded" && (
        <TurnCardBody
          turn={turn}
          place={props.place}
          requestInRow={form === "opened" && !clamped && fitsInRow(turn.request)}
        />
      )}
    </div>
  )
}

/** 改行のある依頼と、添付のある依頼は、行の1行では伝わらない。 */
function fitsInRow(request?: MainViewRequest): boolean {
  return (
    request === undefined ||
    (request.images.length === 0 &&
      request.documents.length === 0 &&
      !request.text.trim().includes("\n"))
  )
}
