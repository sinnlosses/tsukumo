// `HaltPoint`（停止の状況）を Markdown に戻さず直接描く。
// 残したものと戻したものを狭い器で縦に積む切り替えは halt-point-leaf.css が決める。
// 段の帯は、器が狭くて横1列に収まらなければ縦に並べる。

import { use, useRef, type ReactElement } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  MetadataList,
  MetadataListItem,
} from "../../../components/ui/metadata-list/metadata-list.tsx"
import { Step, Stepper } from "../../../components/ui/stepper/stepper.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { useStepRowFit } from "../hooks/use-step-row-fit.ts"
import { InlineMarkdown } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"
import { ReportOutcomeContext } from "./report-outcome-context.ts"

export function HaltPointLeaf(props: {
  readonly part: A2uiReportPart<"HaltPoint">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const rowRef = useRef<HTMLDivElement>(null)
  const fitsRow = useStepRowFit(rowRef, part.steps.length)
  return (
    <ReportLeafFrame value={value} title="" fit={false}>
      <LeafFold fold={part.fold} empty={false}>
        <div ref={rowRef} className={styles["halt-point"]}>
          {part.steps.length > 0 && <StepBand steps={part.steps} fitsRow={fitsRow} />}
          <MetadataList>
            <MetadataListItem label="停止位置">
              <Text element="p" size="inherit" tone="ink" weight="bold" className="">
                <InlineMarkdown text={part.stoppedAt} />
              </Text>
            </MetadataListItem>
            <MetadataListItem label="原因">
              <Text element="p" size="inherit" tone="ink" weight="inherit" className="">
                <InlineMarkdown text={part.cause} />
              </Text>
              <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
                <InlineMarkdown text={part.evidence} />
              </Text>
            </MetadataListItem>
            <MetadataListItem label="現在の状態">
              <div className={styles["halt-point-state"]}>
                <StateItems heading="残したもの" items={part.kept} />
                <StateItems heading="戻したもの" items={part.reverted} />
              </div>
            </MetadataListItem>
            <MetadataListItem label="再開の条件">
              <Text element="p" size="inherit" tone="ink" weight="inherit" className="">
                <InlineMarkdown text={part.needs} />
              </Text>
            </MetadataListItem>
          </MetadataList>
        </div>
      </LeafFold>
    </ReportLeafFrame>
  )
}

type HaltPointStep = A2uiReportPart<"HaltPoint">["steps"][number]

const STEP_STATE_TEXT = {
  done: "済み",
  stopped: "停止",
  todo: "未着手",
} satisfies Record<HaltPointStep["state"], string>

/** 答え待ちで止めた段は、プログレスバーの「答え待ち」と同じ語にする。 */
const AWAITING_ANSWER_TEXT = "答え待ち"

function StepBand(props: {
  readonly steps: readonly HaltPointStep[]
  readonly fitsRow: boolean
}): ReactElement {
  const waiting = use(ReportOutcomeContext) === "awaiting-answer"
  return (
    <Stepper
      progress={{
        kind: "progress",
        activeStep: props.steps.findIndex((step) => step.state === "stopped"),
        emphasizeActive: false,
      }}
      label="作業の段階"
      orientation={props.fitsRow ? "horizontal" : "vertical"}
      joinedTrack
      density="balanced"
      textSize="standard"
    >
      {props.steps.map((step, index) => (
        <Step
          key={`${String(index)}:${step.name}`}
          step={index}
          label={step.name}
          description={
            waiting && step.state === "stopped" ? AWAITING_ANSWER_TEXT : STEP_STATE_TEXT[step.state]
          }
          stopped={step.state === "stopped"}
          stoppedTone={waiting ? "waiting" : "error"}
        />
      ))}
    </Stepper>
  )
}

function StateItems(props: {
  readonly heading: string
  readonly items: readonly string[]
}): ReactElement {
  return (
    <div>
      <Text element="p" size="label" tone="ink-quiet" weight="semibold" className="">
        {props.heading}
      </Text>
      {props.items.length === 0 && (
        <Text element="p" size="inherit" tone="ink-quiet" weight="inherit" className="">
          なし
        </Text>
      )}
      {props.items.length > 0 && (
        <ul className={styles["halt-point-items"]}>
          {props.items.map((item, index) => (
            <li key={`${String(index)}:${item}`}>
              <Text element="span" size="inherit" tone="ink-soft" weight="inherit" className="">
                <InlineMarkdown text={item} />
              </Text>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
