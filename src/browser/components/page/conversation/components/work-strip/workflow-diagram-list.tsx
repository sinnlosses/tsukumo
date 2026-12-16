// 「手順」の全体の詳細の頭に置く、レーンの無い依頼のワークフロースクリプトの図。
// 開いたものは見出し（名前と位置）・1段の図・その直下の手元で、ほかは押すと開く1行に畳む。

import type { ReactElement } from "react"

import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { MAIN_DIAGRAM_SCOPE } from "../../stores/work-strip-step-list.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { handKeyOf } from "./domain/workflow-agent-hand.ts"
import type { WorkStripWorkflow } from "./domain/workflow-run-diagram.ts"
import { OneRowDiagramView } from "./one-row-diagram-view.tsx"
import styles from "./work-strip.module.css"
import { WorkflowAgentHandBody } from "./workflow-agent-hand-body.tsx"

/** ワークフロースクリプトの図を新しい順に並べる。無ければ何も出さない。 */
export function WorkflowDiagrams(props: {
  readonly workflows: readonly WorkStripWorkflow[]
  readonly steps: WorkStripSteps
}): ReactElement {
  const { steps } = props
  return (
    <>
      {props.workflows.map((workflow) => (
        <WorkflowItem key={workflow.taskId} workflow={workflow} steps={steps} />
      ))}
    </>
  )
}

function WorkflowItem(props: {
  readonly workflow: WorkStripWorkflow
  readonly steps: WorkStripSteps
}): ReactElement {
  const { workflow, steps } = props
  const { view } = workflow
  if (view.kind === "folded") {
    const label = [workflow.name, `エージェント ${String(view.agentCount)} 件`, view.duration]
      .filter((part) => part !== "")
      .join("、")
    return (
      <div className={styles["workflow-diagram-folded"]}>
        <ClickableCard
          label={label}
          tone="plain"
          onClick={() => {
            steps.onOpenRun(workflow.taskId)
          }}
          className=""
        >
          <span className={styles["workflow-diagram-row"]}>
            <Text
              element="span"
              size="secondary"
              tone="ink"
              weight="semibold"
              className={styles["workflow-diagram-name"]}
            >
              {workflow.name}
            </Text>
            <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
              エージェント {String(view.agentCount)} 件
            </Text>
            {view.duration !== "" && (
              <Text
                element="span"
                size="label"
                tone="ink-quiet"
                weight="normal"
                className={styles["workflow-diagram-time"]}
              >
                {view.duration}
              </Text>
            )}
          </span>
        </ClickableCard>
      </div>
    )
  }
  return (
    <section aria-label={`${workflow.name} の図`} className={styles["workflow-diagram"]}>
      <p className={styles["workflow-diagram-head"]}>
        <Text
          element="span"
          size="secondary"
          tone="ink"
          weight="semibold"
          className={styles["workflow-diagram-name"]}
        >
          {workflow.name}
        </Text>
        {view.position !== "" && (
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="normal"
            className={styles["work-strip-lane-position"]}
          >
            {view.position}
          </Text>
        )}
      </p>
      <OneRowDiagramView
        diagram={view.diagram}
        {...(view.hand?.chosen === true ? { selected: view.hand.owner } : {})}
        onAgentPress={(index) => {
          steps.onAgentPress(workflow.taskId, index)
        }}
        onMainPress={(first) => {
          steps.onMainPress(workflow.taskId, first)
        }}
        onUnfold={(groupKey) => {
          steps.onUnfoldColumn(MAIN_DIAGRAM_SCOPE, groupKey)
        }}
      />
      {view.hand !== undefined && (
        <WorkflowAgentHandBody key={handKeyOf(view.hand.owner)} hand={view.hand} />
      )}
    </section>
  )
}
