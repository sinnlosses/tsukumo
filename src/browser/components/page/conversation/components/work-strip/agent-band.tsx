// 1段の図の帯1本。状態の印・戻りの印・名札・モデル・末尾の語を1行に並べ、押すと手元がそのエージェントに替わる。
// 縁の色と線種は ClickableCard の tone で出す。印は読み上げの名前が状態を言うので読み上げない。

import type { ReactElement } from "react"

import type { WorkflowDiagramBoxState } from "../../../../../domain/workflow-box-state.ts"
import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { CheckIcon, ReturnIcon } from "../../../../ui/icon/icon.tsx"
import { Text, type TextTone, type TextWeight } from "../../../../ui/text/text.tsx"
import type { AgentBand, BandTail } from "./domain/band-group.ts"
import { agentBandLabelOf, bandTailWordOf } from "./domain/workflow-diagram-view.ts"
import styles from "./work-strip.module.css"

const BAND_TONE = {
  running: "accent",
  failed: "danger",
  waiting: "dashed",
  done: "plain",
  stopped: "plain",
} as const satisfies Record<WorkflowDiagramBoxState, "plain" | "accent" | "danger" | "dashed">

const NAME_LOOK = {
  running: { tone: "ink", weight: "bold" },
  failed: { tone: "ink", weight: "semibold" },
  waiting: { tone: "ink-soft", weight: "normal" },
  done: { tone: "ink-soft", weight: "normal" },
  stopped: { tone: "ink-soft", weight: "normal" },
} as const satisfies Record<
  WorkflowDiagramBoxState,
  { readonly tone: TextTone; readonly weight: TextWeight }
>

/** 末尾の語の色。赤は失敗だけ。 */
export const TAIL_TONE = {
  running: "ink-quiet",
  waiting: "ink-quiet",
  done: "ink-quiet",
  sentBack: "state-warn",
  failed: "state-ng",
  stopped: "ink-quiet",
} as const satisfies Record<BandTail["kind"], TextTone>

/** `compact` は線だけにした段に収まる帯で、印だけを出し、名札と末尾の語を `title` に下げる。 */
export function AgentBandCard(props: {
  readonly band: AgentBand
  readonly compact: boolean
  readonly pressed: boolean
  readonly onPress: () => void
}): ReactElement {
  const { band } = props
  const label = agentBandLabelOf(band)
  const name = NAME_LOOK[band.state]
  return (
    <div title={props.compact ? label : band.agentType} data-band={band.index}>
      <ClickableCard
        label={label}
        tone={BAND_TONE[band.state]}
        pressed={props.pressed}
        onClick={props.onPress}
        className=""
      >
        <span className={styles["agent-band-row"]}>
          <BandMark state={band.state} />
          {band.redo && (
            <span aria-hidden="true" className={styles["agent-band-redo"]}>
              <ReturnIcon />
            </span>
          )}
          {!props.compact && (
            <>
              <Text
                element="span"
                size="label"
                tone={name.tone}
                weight={name.weight}
                className={styles["agent-band-name"]}
              >
                {band.name}
              </Text>
              {band.model !== "" && (
                <Text
                  element="span"
                  size="label"
                  tone="ink-quiet"
                  weight="normal"
                  className={styles["agent-band-model"]}
                >
                  {band.model}
                </Text>
              )}
              <Text
                element="span"
                size="label"
                tone={TAIL_TONE[band.tail.kind]}
                weight="normal"
                className={styles["agent-band-tail"]}
              >
                {bandTailWordOf(band.tail)}
              </Text>
            </>
          )}
        </span>
      </ClickableCard>
    </div>
  )
}

/** 作業中は点・済みはチェック・待ちは輪・失敗と止まったは四角。 */
export function BandMark(props: { readonly state: WorkflowDiagramBoxState }): ReactElement {
  return (
    <span aria-hidden="true" className={styles["agent-band-mark"]} data-state={props.state}>
      {props.state === "running" && <span className={styles["agent-band-dot"]} />}
      {props.state === "done" && <CheckIcon />}
      {props.state === "waiting" && <span className={styles["agent-band-ring"]} />}
      {(props.state === "failed" || props.state === "stopped") && (
        <span className={styles["agent-band-square"]} />
      )}
    </span>
  )
}
