// レーンの並びの下に置く「メインの工程」の1行。手順のある項を押すと、行の下に手元を開く。

import type { ReactElement } from "react"

import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { MainLine, MainLineStage } from "./domain/main-line.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { StageHandBody } from "./process-sheet-hand.tsx"
import { GoToInquiry, LooseSteps, NAME_LOOK, StageMark } from "./process-sheet.tsx"
import styles from "./work-strip.module.css"

export function MainLineRow(props: {
  readonly line: MainLine
  readonly steps: WorkStripSteps
  /** 行の右端に依頼全体の経過を出すか。 */
  readonly showsElapsed: boolean
}): ReactElement {
  const { line, steps } = props
  const opened = line.stages.find((stage) => stage.open)
  const asking = line.stages.some((stage) => stage.state === "asking")
  return (
    <section aria-label="メインの工程" className={styles["main-line"]}>
      <ol className={styles["main-line-stages"]}>
        {line.stages.map((stage, position) => (
          <li
            key={stage.key}
            className={styles["main-line-item"]}
            data-main-stage={stage.key}
            data-stage-state={stage.state}
          >
            {position > 0 && (
              <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
                <span aria-hidden="true">→</span>
              </Text>
            )}
            {stage.hand === undefined ? (
              <span className={styles["main-line-stage"]}>
                <StageFace stage={stage} />
              </span>
            ) : (
              <RowButton
                className={styles["main-line-stage"]}
                hover="self"
                disclosure={{ kind: "expander", expanded: stage.open }}
                onClick={() => {
                  if (stage.open) {
                    steps.onCloseStage()
                  } else {
                    steps.onOpenMainStage(stage.key)
                  }
                }}
              >
                <StageFace stage={stage} />
              </RowButton>
            )}
          </li>
        ))}
      </ol>
      {props.showsElapsed && steps.elapsedLabel !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="normal"
          className={styles["main-line-elapsed"]}
        >
          {steps.elapsedLabel}
        </Text>
      )}
      {asking && steps.inquiry.kind === "offered" && (
        <div>
          <GoToInquiry press={steps.inquiry.press} />
        </div>
      )}
      {opened?.hand !== undefined && (
        <div className={styles["main-line-hand"]}>
          <StageHandBody hand={opened.hand} label={opened.name} onExpand={steps.onExpandHand} />
        </div>
      )}
      {line.loose !== undefined && (
        <LooseSteps loose={line.loose} onExpandHand={steps.onExpandHand} />
      )}
    </section>
  )
}

function StageFace(props: { readonly stage: MainLineStage }): ReactElement {
  const { stage } = props
  const look = NAME_LOOK[stage.state]
  return (
    <>
      <StageMark state={stage.state} />
      <Text
        element="span"
        size="secondary"
        tone={look.tone}
        weight={look.weight}
        className={styles["main-line-name"]}
      >
        {stage.name}
        {stage.state === "skipped" && "（飛ばした）"}
      </Text>
      {stage.settled !== "" && (
        <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
          {stage.settled}
        </Text>
      )}
    </>
  )
}
