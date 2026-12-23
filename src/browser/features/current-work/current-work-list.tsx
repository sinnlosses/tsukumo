// 依頼の手順の一覧。札「いまの作業」を押すと開く中身。
//
// どこに重ねるか（位置・幅・高さの上限）は置く側が `className` で決め、ここは一覧の箱と中身だけを持つ。

import clsx from "clsx"
import { Fragment, type ReactElement } from "react"

import { Button } from "../../components/ui/button/button.tsx"
import { CheckIcon } from "../../components/ui/icon/icon.tsx"
import { Surface } from "../../components/ui/surface/surface.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import { CurrentWorkBackground } from "./current-work-background.tsx"
import type { CurrentWorkLane, CurrentWorkLanePhase } from "./current-work-lane.ts"
import styles from "./current-work-list.module.css"
import { CurrentWorkStepGroup } from "./current-work-step-group.tsx"
import type { CurrentWorkPlanPhase, CurrentWorkPlanSpan } from "./current-work-view.ts"
import type { CurrentWork } from "./use-current-work.ts"

type CurrentWorkListProps = {
  /** 開くボタンの `aria-controls` が指す id。 */
  readonly id: string
  readonly work: CurrentWork
  readonly className: string
}

/** 答え待ちのときに一覧へ出す口。 */
const GO_TO_INQUIRY_LABEL = "お伺いへ"

export function CurrentWorkList(props: CurrentWorkListProps): ReactElement {
  const { work } = props

  return (
    <div
      id={props.id}
      className={clsx(styles["current-work-list-region"], props.className)}
      role="region"
    >
      <Surface
        tone="surface"
        space="none"
        radius="md"
        shadow="none"
        className={styles["current-work-list"]}
      >
        <Text
          element="p"
          size="inherit"
          tone="inherit"
          weight="semibold"
          className={styles["current-work-heading"]}
        >
          {work.wordLabel}
        </Text>
        {work.pendingHint.kind === "inquiry" && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["current-work-go-to-inquiry"]}
            onClick={work.pendingHint.onGoToInquiry}
          >
            {GO_TO_INQUIRY_LABEL}
          </Button>
        )}
        {work.plan.kind === "planned" && (
          <>
            <Text
              element="p"
              size="inherit"
              tone="ink-quiet"
              weight="inherit"
              className={styles["current-work-plan-heading"]}
            >
              {work.plan.headingLabel}
            </Text>
            <div className={styles["current-work-plan-spans"]}>
              {work.plan.spans.map((span) => (
                <CurrentWorkPlanSpan key={span.key} span={span} />
              ))}
            </div>
          </>
        )}
        {work.plan.kind === "lanes" && (
          <>
            <Text
              element="p"
              size="inherit"
              tone="ink-quiet"
              weight="inherit"
              className={styles["current-work-plan-heading"]}
            >
              {work.plan.headingLabel}
            </Text>
            <div className={styles["current-work-plan-spans"]}>
              {work.plan.lanes.map((lane) => (
                <CurrentWorkLaneSection key={lane.key} lane={lane} />
              ))}
            </div>
          </>
        )}
        {work.carriedLanes.length > 0 && (
          <div className={styles["current-work-plan-spans"]}>
            {work.carriedLanes.map((lane, index) => (
              <Fragment key={lane.key}>
                {lane.origin !== undefined &&
                  work.carriedLanes[index - 1]?.origin?.turnId !== lane.origin.turnId && (
                    <Text
                      element="p"
                      size="inherit"
                      tone="ink-quiet"
                      weight="inherit"
                      className={styles["current-work-plan-heading"]}
                    >
                      {["持ち越したレーン", lane.origin.title]
                        .filter((part) => part !== "")
                        .join(" · ")}
                    </Text>
                  )}
                <CurrentWorkLaneSection lane={lane} />
              </Fragment>
            ))}
          </div>
        )}
        {work.runningStep.kind !== "none" && (
          <div className={styles["current-work-full"]}>
            <Text
              element="p"
              size="inherit"
              tone="ink-quiet"
              weight="inherit"
              className={styles["current-work-full-heading"]}
            >
              実行中の {work.runningStep.toolName}
            </Text>
            <pre className={styles["current-work-full-text"]}>
              <code>{work.runningStep.fullText}</code>
            </pre>
          </div>
        )}
        <CurrentWorkBackground list={work.backgroundList} runningMark="spin" />
        {work.stepList.kind === "steps" ? (
          <>
            <Text
              element="p"
              size="inherit"
              tone="ink-quiet"
              weight="inherit"
              className={styles["current-work-steps-heading"]}
            >
              {work.stepList.headingLabel}
            </Text>
            {work.stepList.groups.map((group) => (
              <CurrentWorkStepGroup key={group.key} group={group} runningMark="spin" />
            ))}
            {work.stepList.toggleAll.kind === "expandable" && (
              <Button
                variant="ghost"
                size="label"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                className={styles["current-work-toggle-all"]}
                onClick={work.stepList.onToggleExpanded}
              >
                {work.stepList.toggleAll.label}
              </Button>
            )}
          </>
        ) : (
          <Text element="p" size="inherit" tone="ink-quiet" weight="inherit" className="">
            {work.stepList.kind === "no-request"
              ? "まだ依頼が無い"
              : "この依頼ではまだツールを使っていない"}
          </Text>
        )}
      </Surface>
    </div>
  )
}

/** レーン1本。見出し（状態の印・タスク ID・題・経過）の下に、そのレーンのフェーズを縦に並べる。 */
function CurrentWorkLaneSection(props: { readonly lane: CurrentWorkLane }): ReactElement {
  const { lane } = props
  return (
    <section aria-label={`${lane.taskId} ${lane.title}`} className={styles["current-work-lane"]}>
      <p className={styles["current-work-lane-head"]}>
        <span
          className={styles["current-work-lane-mark"]}
          data-mark={lane.mark}
          role="img"
          aria-label={lane.statusLabel}
        >
          {lane.mark === "check" ? <CheckIcon /> : <span />}
        </span>
        <span className={styles["current-work-lane-id"]}>{lane.taskId}</span>
        <span className={styles["current-work-lane-title"]}>{lane.title}</span>
        <span className={styles["current-work-lane-elapsed"]}>{lane.elapsed}</span>
      </p>
      <ol className={styles["current-work-lane-phases"]}>
        {lane.phases.map((phase) => (
          <CurrentWorkLanePhaseRow key={phase.key} phase={phase} />
        ))}
      </ol>
    </section>
  )
}

/** レーンのフェーズ1行。済んだ・今・残りの見分けは頭の印（✓・点・輪）が持ち、今の行は地の色でも示す。 */
function CurrentWorkLanePhaseRow(props: { readonly phase: CurrentWorkLanePhase }): ReactElement {
  const { phase } = props
  return (
    <li
      className={styles["current-work-lane-phase"]}
      data-state={phase.state}
      data-skipped={String(phase.skipped)}
      aria-current={phase.state === "current" ? "step" : undefined}
    >
      <span aria-hidden="true" className={styles["current-work-lane-phase-mark"]}>
        {phase.state === "done" ? <CheckIcon /> : <span />}
      </span>
      <span className={styles["current-work-lane-phase-name"]}>{phase.name}</span>
      <span className={styles["current-work-lane-phase-role"]}>{phase.role}</span>
      <span className={styles["current-work-lane-phase-duration"]}>{phase.duration}</span>
    </li>
  )
}

/** ワークプランの群1行（前・本・後）。範囲が無い依頼は群の名を持たず、行の頭の名を出さない。 */
function CurrentWorkPlanSpan(props: { readonly span: CurrentWorkPlanSpan }): ReactElement {
  const { span } = props
  return (
    <div className={styles["current-work-plan-span"]}>
      {span.name !== "" && (
        <span
          className={clsx(
            styles["current-work-plan-span-name"],
            span.current && styles["current-work-plan-span-current"],
          )}
        >
          {span.name}
        </span>
      )}
      <ol className={styles["current-work-plan"]}>
        {span.phases.map((phase) => (
          <CurrentWorkPlanPhase key={phase.key} phase={phase} />
        ))}
      </ol>
    </div>
  )
}

/** ワークプランのフェーズ1つ。済んだ・今・残りの見分けは頭の丸（✓ / 差し色の番号 / 番号）が持ち、枠と地は補助。 */
function CurrentWorkPlanPhase(props: { readonly phase: CurrentWorkPlanPhase }): ReactElement {
  const { phase } = props
  return (
    <li
      className={clsx(
        styles["current-work-plan-phase"],
        phase.state === "done" && styles["current-work-plan-phase-done"],
        phase.skipped && styles["current-work-plan-phase-skipped"],
        phase.state === "current" && styles["current-work-plan-phase-current"],
      )}
    >
      <b>{phase.mark}</b>
      {phase.name}
    </li>
  )
}
