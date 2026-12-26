// 「手順」の面の1段の図。1行目に段（ピルの区間と同じ並び）、2行目に帯の群を、段と同じ列の格子に置く。
// 群の位置と幅・帯の並び・線だけにする段は domain の `OneRowDiagram` が決め、ここは格子に置くだけ。

import type { ReactElement } from "react"

import type { WorkSegmentState } from "../../../../../../shared/session/work-segment.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { CheckIcon } from "../../../../ui/icon/icon.tsx"
import { Text, type TextTone } from "../../../../ui/text/text.tsx"
import { AgentBandCard } from "./agent-band.tsx"
import type { AgentBandGroup, OthersBand } from "./domain/band-group.ts"
import type { DiagramStage, MainBandGroup, OneRowDiagram } from "./domain/one-row-diagram.ts"
import type { WorkflowHandOwner } from "./domain/workflow-agent-hand.ts"
import styles from "./work-strip.module.css"

/** 今の段は名前を切らない幅、これからの段は狭い取り分、済んだ段が残りを分ける。線だけの段はさらに狭い。 */
const STAGE_TRACK = {
  current: "minmax(max-content, 1.3fr)",
  asking: "minmax(max-content, 1.3fr)",
  done: "minmax(0, 1fr)",
  upcoming: "minmax(0, 0.5fr)",
} satisfies Record<WorkSegmentState, string>

const FOLDED_TRACK = "minmax(0, 0.42fr)"

const STAGE_NAME_TONE = {
  current: "ink",
  asking: "ink",
  done: "ink-soft",
  upcoming: "ink-quiet",
} as const satisfies Record<WorkSegmentState, TextTone>

const MAIN_WORD = "メイン"

/**
 * `selected` は利用者が選んだ手元の持ち主（自動で選んだ手元は渡さない）。
 * 押した帯の `index`、押した「メイン」の群の `first`、「ほか n 件」を押した群の `key` を返す。
 */
export function OneRowDiagramView(props: {
  readonly diagram: OneRowDiagram
  readonly selected?: WorkflowHandOwner
  readonly onAgentPress: (index: number) => void
  readonly onMainPress: (first: number) => void
  readonly onUnfold: (groupKey: string) => void
}): ReactElement {
  const { diagram } = props
  const folded = diagram.doneFold?.count ?? 0
  return (
    <div
      className={styles["one-row-diagram"]}
      style={{
        "--stage-tracks": diagram.stages
          .map((stage, position) => (position < folded ? FOLDED_TRACK : STAGE_TRACK[stage.state]))
          .join(" "),
      }}
    >
      {diagram.stages.map((stage, position) => (
        <StageCell key={stage.key} stage={stage} position={position} folded={position < folded} />
      ))}
      {diagram.doneFold !== undefined && (
        <span
          className={styles["one-row-done-fold"]}
          style={{ gridColumn: `1 / span ${String(diagram.doneFold.count)}` }}
        >
          <span aria-hidden="true" className={styles["one-row-stage-check"]}>
            <CheckIcon />
          </span>
          <Text
            element="span"
            size="label"
            tone="ink-soft"
            weight="normal"
            className={styles["one-row-stage-label"]}
          >
            済んだ {String(diagram.doneFold.count)} フェーズ
          </Text>
          {diagram.doneFold.total !== "" && (
            <Text
              element="span"
              size="label"
              tone="ink-quiet"
              weight="normal"
              className={styles["one-row-done-fold-total"]}
            >
              {diagram.doneFold.total}
            </Text>
          )}
        </span>
      )}
      {diagram.groups.map((group) =>
        group.kind === "agents" ? (
          <AgentGroup
            key={group.key}
            group={group}
            compact={group.first + group.span <= folded}
            {...(props.selected === undefined ? {} : { selected: props.selected })}
            onAgentPress={props.onAgentPress}
            onUnfold={props.onUnfold}
          />
        ) : (
          <MainGroup
            key={`main-${String(group.first)}`}
            group={group}
            pressed={props.selected?.kind === "main" && props.selected.first === group.first}
            onPress={() => {
              props.onMainPress(group.first)
            }}
          />
        ),
      )}
    </div>
  )
}

function StageCell(props: {
  readonly stage: DiagramStage
  readonly position: number
  readonly folded: boolean
}): ReactElement {
  const { stage } = props
  const current = stage.state === "current" || stage.state === "asking"
  return (
    <div
      className={styles["one-row-stage"]}
      data-stage-key={stage.key}
      data-stage-state={stage.state}
      data-folded={props.folded}
      title={stage.duration === "" ? stage.name : `${stage.name} · ${stage.duration}`}
      style={{ gridColumn: String(props.position + 1) }}
    >
      <span aria-hidden="true" className={styles["one-row-stage-line"]} />
      {!props.folded && (
        <>
          <span className={styles["one-row-stage-name"]}>
            {stage.state === "done" && (
              <span aria-hidden="true" className={styles["one-row-stage-check"]}>
                <CheckIcon />
              </span>
            )}
            <Text
              element="span"
              size="label"
              tone={STAGE_NAME_TONE[stage.state]}
              weight={current ? "bold" : "normal"}
              className={styles["one-row-stage-label"]}
            >
              {stage.name}
            </Text>
          </span>
          <Text
            element="span"
            size="label"
            tone={current ? "ink-soft" : "ink-quiet"}
            weight="normal"
            className={styles["one-row-stage-time"]}
          >
            {stage.duration}
          </Text>
        </>
      )}
    </div>
  )
}

function AgentGroup(props: {
  readonly group: AgentBandGroup
  readonly compact: boolean
  readonly selected?: WorkflowHandOwner
  readonly onAgentPress: (index: number) => void
  readonly onUnfold: (groupKey: string) => void
}): ReactElement {
  const { group, selected } = props
  return (
    <div className={styles["one-row-group"]} style={groupPlaceOf(group)}>
      {group.bands.map((band) => (
        <AgentBandCard
          key={band.index}
          band={band}
          compact={props.compact}
          pressed={selected?.kind === "agent" && selected.index === band.index}
          onPress={() => {
            props.onAgentPress(band.index)
          }}
        />
      ))}
      {group.others !== undefined && (
        <OthersCard
          others={group.others}
          onPress={() => {
            props.onUnfold(group.key)
          }}
        />
      )}
    </div>
  )
}

/** 「ほか n 件」。畳んだ帯の状態ごとの数を右に添え、押すとその群の帯を全部出す。 */
function OthersCard(props: {
  readonly others: OthersBand
  readonly onPress: () => void
}): ReactElement {
  const { others } = props
  const counts = others.counts.map((count) => count.label).join(" ")
  return (
    <ClickableCard
      label={`ほか ${String(others.count)} 件、${counts}`}
      tone="plain"
      onClick={props.onPress}
      className=""
    >
      <span className={styles["agent-band-row"]}>
        <Text
          element="span"
          size="label"
          tone="ink-soft"
          weight="normal"
          className={styles["agent-band-name"]}
        >
          ほか {String(others.count)} 件
        </Text>
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="normal"
          className={styles["agent-band-tail"]}
        >
          {counts}
        </Text>
      </span>
    </ClickableCard>
  )
}

/** 手順のある群は押せる「メイン」、手順の無い群は押せない字。どちらも薄い字。 */
function MainGroup(props: {
  readonly group: MainBandGroup
  readonly pressed: boolean
  readonly onPress: () => void
}): ReactElement {
  const { group } = props
  return (
    <div className={styles["one-row-group"]} style={groupPlaceOf(group)} data-main={group.first}>
      {group.steps.length > 0 ? (
        <Button
          variant="ghost"
          size="label"
          pressed={props.pressed ? "on" : "off"}
          disabled={false}
          ariaLabel={`${MAIN_WORD}の手順 ${String(group.steps.length)} 件`}
          disclosure={{ kind: "none" }}
          className={styles["one-row-main-button"]}
          onClick={props.onPress}
        >
          <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
            {MAIN_WORD}
          </Text>
        </Button>
      ) : (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="normal"
          className={styles["one-row-main-note"]}
        >
          {MAIN_WORD}
        </Text>
      )}
    </div>
  )
}

function groupPlaceOf(group: { readonly first: number; readonly span: number }): {
  readonly gridColumn: string
} {
  return { gridColumn: `${String(group.first + 1)} / span ${String(group.span)}` }
}
