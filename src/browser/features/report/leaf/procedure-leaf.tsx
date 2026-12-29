// `Procedure`（読み手が実行する手順）を直接描く。
// 失敗時の対処は手順の下に開いたまま置き、戻り先を押すとその手順へ送って題を一時的に強調する。

import { type ReactElement, useRef, useState } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  REPORT_CHECK_MARKS,
  REPORT_CHECK_WORDS,
} from "../../../../shared/report/report-check-view.ts"
import { plainInlineMarkdown } from "../../../../shared/report/report-inline-markdown.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { ReturnIcon } from "../../../components/ui/icon/icon.tsx"
import { RowButton } from "../../../components/ui/row-button/row-button.tsx"
import {
  CommandFrame,
  ConditionBox,
  Flash,
  RaisedPanel,
  StepNumber,
  StepRail,
} from "../../../components/ui/step-face/step-face.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import { IRREVERSIBLE_LABEL } from "../../../domain/irreversible-label.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { smoothScrollBehavior } from "../../../stores/gear-preference-seed.ts"
import { markBidiControls } from "../../../utils/bidi-control.ts"
import { InlineMarkdown } from "../markdown.tsx"
import { CopyButton } from "../renderer/copy-button.tsx"
import { shellCommands } from "../renderer/shell-line.ts"
import styles from "./leaf.module.css"
import { LeafFold, ReportLeafFrame } from "./report-leaf-frame.tsx"

type Step = A2uiReportPart<"Procedure">["steps"][number]

const NO_EMPHASIS = { index: -1, count: 0 }

const RESULT_TONES = {
  ok: "ok",
  ng: "ng",
  unobserved: "warn",
  blocked: "neutral",
} as const satisfies Record<NonNullable<Step["result"]>, string>

export function ProcedureLeaf(props: {
  readonly part: A2uiReportPart<"Procedure">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const listRef = useRef<HTMLOListElement>(null)
  // `count` は同じ手順を続けて押しても強調をやり直すための鍵。
  const [emphasis, setEmphasis] = useState(NO_EMPHASIS)

  const goBack = (index: number): void => {
    listRef.current?.children[index]?.scrollIntoView({
      block: "center",
      behavior: smoothScrollBehavior(),
    })
    setEmphasis((previous) => ({ index, count: previous.count + 1 }))
  }

  return (
    <ReportLeafFrame value={value} title="" fit={false}>
      <LeafFold fold={part.fold} empty={false}>
        {/* 図表番号の枠が無いので、結論や見出しとのあきは流れの器として取る。 */}
        <div className={styles.procedure} data-report-flow>
          <ol ref={listRef} className={styles["procedure-list"]}>
            {part.steps.map((step, index) => (
              <ProcedureStep
                key={`${String(index)}:${step.title}`}
                step={step}
                number={index + 1}
                steps={part.steps}
                emphasisCount={emphasis.index === index ? emphasis.count : 0}
                onBack={goBack}
                onEmphasisEnd={() => {
                  setEmphasis(NO_EMPHASIS)
                }}
              />
            ))}
          </ol>
        </div>
      </LeafFold>
    </ReportLeafFrame>
  )
}

function ProcedureStep(props: {
  readonly step: Step
  readonly number: number
  readonly steps: readonly Step[]
  readonly emphasisCount: number
  readonly onBack: (index: number) => void
  readonly onEmphasisEnd: () => void
}): ReactElement {
  const { step, number } = props
  return (
    <li className={styles["procedure-step"]}>
      <StepRail value={number} connected={number < props.steps.length} className="" />
      <div className={styles["procedure-body"]}>
        <div className={styles["procedure-main"]}>
          <div className={styles["procedure-head"]}>
            <Flash count={props.emphasisCount} onEnd={props.onEmphasisEnd}>
              <Text element="span" size="inherit" tone="ink" weight="bold" className="">
                <InlineMarkdown text={step.title} />
              </Text>
            </Flash>
            {step.when !== "" && (
              <ConditionBox>
                <InlineMarkdown text={step.when} />
              </ConditionBox>
            )}
            {step.irreversible && (
              <Badge tone="ng" className="">
                {IRREVERSIBLE_LABEL}
              </Badge>
            )}
            {(step.duration !== "" || step.result !== undefined) && (
              <span className={styles["procedure-side"]}>
                {step.duration !== "" && (
                  <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
                    {step.duration}
                  </Text>
                )}
                {step.result !== undefined && (
                  <Badge tone={RESULT_TONES[step.result]} className="">
                    {`${REPORT_CHECK_MARKS[step.result]} ${REPORT_CHECK_WORDS[step.result]}`}
                  </Badge>
                )}
              </span>
            )}
          </div>
          {step.detail !== "" && (
            <p>
              <InlineMarkdown text={step.detail} />
            </p>
          )}
          <Commands source={step.command} label={`手順${String(number)}のコマンド`} />
          {step.expected !== "" && (
            <p>
              <Key>成功時</Key>
              <InlineMarkdown text={step.expected} />
            </p>
          )}
        </div>
        {step.failures.length > 0 && (
          <RaisedPanel className={styles["procedure-failures"] ?? ""}>
            {step.failures.map((failure, index) => (
              <Failure
                key={`${String(index)}:${failure.symptom}`}
                failure={failure}
                target={props.steps.findIndex((other) => other.title === failure.backTo)}
                label={`手順${String(number)}の対処${String(index + 1)}のコマンド`}
                onBack={props.onBack}
              />
            ))}
          </RaisedPanel>
        )}
      </div>
    </li>
  )
}

function Failure(props: {
  readonly failure: Step["failures"][number]
  /** 戻り先の手順の添字。戻り先を持たなければ -1。 */
  readonly target: number
  readonly label: string
  readonly onBack: (index: number) => void
}): ReactElement {
  const { failure, target } = props
  return (
    <div className={styles["procedure-failure"]}>
      <p className={styles["procedure-symptom"]}>
        <Key>失敗時</Key>
        <Text element="span" size="inherit" tone="ink" weight="semibold" className="">
          <InlineMarkdown text={failure.symptom} />
        </Text>
      </p>
      <p>
        <InlineMarkdown text={failure.remedy} />
      </p>
      <Commands source={failure.command} label={props.label} />
      {failure.backTo !== "" && target >= 0 && (
        <RowButton
          className={styles["procedure-back"] ?? ""}
          hover="self"
          onClick={() => {
            props.onBack(target)
          }}
        >
          <ReturnIcon />
          <StepNumber value={target + 1} size="sm" />
          <span>{plainInlineMarkdown(failure.backTo)}</span>
        </RowButton>
      )}
    </div>
  )
}

function Key(props: { readonly children: string }): ReactElement {
  return (
    <Text
      element="span"
      size="label"
      tone="ink-quiet"
      weight="normal"
      className={styles["procedure-key"] ?? ""}
    >
      {props.children}
    </Text>
  )
}

/** 1つのコマンドごとの枠と写すボタン。コマンドが無ければ何も描かない。 */
function Commands(props: { readonly source: string; readonly label: string }): ReactElement {
  // 書き手が付けた頭の `$ ` は先に外す。残すと、`$ ` の無い行が出力と読まれて落ちる。
  const source = props.source
    .split("\n")
    .map((line) => line.replace(/^\$ /, ""))
    .join("\n")
  const commands = shellCommands("bash", source)
  return (
    <>
      {commands.map((command, index) => (
        <CommandFrame
          key={command.firstLine}
          text={markBidiControls(command.text)}
          action={
            <CopyButton
              text={command.text}
              label={`${props.label}${commands.length > 1 ? `（${String(index + 1)}つ目）` : ""}をコピー`}
            />
          }
        />
      ))}
    </>
  )
}
