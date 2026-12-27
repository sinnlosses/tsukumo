// 工程表の手元。エージェントの手順か、メインの手順を古い順に並べ、下に全部を出す口を置く。

import type { ReactElement } from "react"

import { CurrentWorkStepGroup } from "../../../../../features/current-work/current-work-step-group.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { VisuallyHidden } from "../../../../ui/visually-hidden/visually-hidden.tsx"
import type { StageHand } from "./domain/process-sheet-hand.ts"
import type { WorkflowHandStep } from "./domain/workflow-agent-hand.ts"
import styles from "./work-strip.module.css"

const STEP_WORD = {
  running: "走っている",
  done: "",
  failed: "失敗",
} satisfies Record<WorkflowHandStep["state"], string>

/** `label` は手元の持ち主（エージェントの名札か行の名前）。 */
export function StageHandBody(props: {
  readonly hand: StageHand
  readonly label: string
  readonly onExpand: (key: string) => void
}): ReactElement {
  const { hand } = props
  const { rest } = hand
  return (
    <section aria-label={`${props.label} の手元`} className={styles["process-sheet-hand"]}>
      {hand.kind === "agent" ? (
        <ol className={styles["process-sheet-hand-list"]}>
          {hand.steps.map((step) => (
            <HandStep key={step.key} step={step} />
          ))}
        </ol>
      ) : (
        hand.groups.map((group) => (
          <CurrentWorkStepGroup key={group.key} group={group} runningMark="still" />
        ))
      )}
      {rest.kind === "folded" && (
        <Button
          variant="text-link"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["process-sheet-more"]}
          onClick={() => {
            props.onExpand(hand.key)
          }}
        >
          手順 {String(hand.total)}件をすべて見る
        </Button>
      )}
      {rest.kind === "unseen" && (
        <Text element="p" size="label" tone="ink-quiet" weight="normal" className="">
          ほか {String(rest.count)} 件
        </Text>
      )}
    </section>
  )
}

function HandStep(props: { readonly step: WorkflowHandStep }): ReactElement {
  const { step } = props
  const word = STEP_WORD[step.state]
  return (
    <li className={styles["process-sheet-hand-step"]}>
      <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
        {step.clock}
      </Text>
      <Text
        element="span"
        size="label"
        tone={step.state === "failed" ? "state-ng" : step.state === "running" ? "ink" : "ink-soft"}
        weight="normal"
        className={styles["process-sheet-hand-what"]}
      >
        {word !== "" && <VisuallyHidden element="span">{word} </VisuallyHidden>}
        {step.target === "" ? step.tool : `${step.tool}  ${step.target}`}
      </Text>
      <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
        {step.elapsed}
      </Text>
    </li>
  )
}
