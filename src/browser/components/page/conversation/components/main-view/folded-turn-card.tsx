// 畳んだやり取りのカード。開いたあとは、同じ要素のまま、閉じるための1行の形で全文の上に残る。

import { useId, type ReactElement, type Ref } from "react"

import type { MainViewTurn } from "../../../../../domain/main-view/main-view-shape.ts"
import { useSession } from "../../../../../stores/session.ts"
import { localTimeZoneId } from "../../../../../utils/clock.ts"
import { DisclosureMark } from "../../../../ui/disclosure/disclosure.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { useOpenedTurns } from "../../stores/opened-turn.ts"
import { type FoldedConclusion, foldedTurnOf, type FoldedTurnCounts } from "./domain/folded-turn.ts"
import { READING_ROW_ATTRIBUTE, requestMarkOf } from "./domain/reading-mark.ts"
import { type TurnSpan, turnSpanParts } from "./domain/turn-span.ts"
import styles from "./main-view.module.css"

const NO_REPORT_TEXT = "（レポートなし）"

/** 結論の頭に置く、どう終わったかの語。 */
const ENDING_WORDS = { failed: "失敗", interrupted: "中断", answered: "回答" } as const

export function FoldedTurnCard(props: {
  readonly turn: MainViewTurn
  readonly opened: boolean
  readonly span: TurnSpan
  /** 依頼の字の要素。1行か2行に切れているかを外から測る。 */
  readonly requestRef: Ref<HTMLSpanElement>
}): ReactElement {
  const { turn, opened } = props
  const conclusionId = useId()
  const generation = useSession((session) => session.generation)
  const toggle = useOpenedTurns((state) => state.toggle)
  const folded = foldedTurnOf(turn)
  const facts = [
    ...spanFacts(turnSpanParts(props.span, localTimeZoneId())),
    ...countFacts(folded.counts),
  ]

  return (
    <div
      className={styles["turn-fold"]}
      data-opened={String(opened)}
      {...{ [READING_ROW_ATTRIBUTE]: requestMarkOf(turn.id) }}
    >
      <RowButton
        hover="self"
        className={styles["turn-fold-row"]}
        disclosure={{ kind: "expander", expanded: opened }}
        ariaLabel={`全文: ${folded.request}`}
        {...(opened ? {} : { ariaDescribedBy: conclusionId })}
        onClick={() => {
          toggle(generation, turn.id)
        }}
      >
        <DisclosureMark open={opened} />
        {/* 切れているかは要素が付いた時に測るので、行の形が替わるたびに作り直す。 */}
        <span
          key={opened ? "row" : "card"}
          className={styles["turn-fold-request"]}
          ref={props.requestRef}
        >
          {folded.request}
        </span>
        {!opened && (
          <span id={conclusionId} className={styles["turn-fold-conclusion"]}>
            <Conclusion conclusion={folded.conclusion} />
          </span>
        )}
        {facts.length > 0 && (
          <span className={styles["turn-fold-facts"]}>
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </span>
        )}
      </RowButton>
    </div>
  )
}

function Conclusion(props: { readonly conclusion: FoldedConclusion }): ReactElement {
  const { conclusion } = props
  switch (conclusion.kind) {
    case "none":
      return <span className={styles["turn-fold-absent"]}>{NO_REPORT_TEXT}</span>
    case "text":
      return <>{conclusion.text}</>
    case "failed":
    case "interrupted":
    case "answered":
      return (
        <>
          <span className={styles["turn-fold-ending"]} data-ending={conclusion.kind}>
            {ENDING_WORDS[conclusion.kind]}
          </span>
          {conclusion.text !== "" && ` ${conclusion.text}`}
        </>
      )
  }
}

function spanFacts([startedAt, duration]: readonly string[]): readonly string[] {
  return [
    ...(startedAt === undefined ? [] : [startedAt]),
    ...(duration === undefined ? [] : [`所要 ${duration}`]),
  ]
}

function countFacts(counts: FoldedTurnCounts): readonly string[] {
  return (
    [
      ["図・表", counts.figures],
      ["画像", counts.images],
      ["補足", counts.asides],
    ] as const
  ).flatMap(([name, count]) => (count === 0 ? [] : [`${name} ${String(count)}件`]))
}
