// 「手順」の面の縦の工程表。どの行・畳み・手元が開いているかは `ProcessSheet` が持ち、ここは描いて、押された口を返すだけ。

import { type ReactElement, useId } from "react"

import { useTabStopGroup } from "../../../../../domain/use-tab-stop-group.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { Collapsible } from "../../../../ui/collapsible/collapsible.tsx"
import { CheckIcon, CloseIcon, ReturnIcon } from "../../../../ui/icon/icon.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Text, type TextTone, type TextWeight } from "../../../../ui/text/text.tsx"
import { VisuallyHidden } from "../../../../ui/visually-hidden/visually-hidden.tsx"
import { BandMark, TAIL_TONE } from "./agent-band.tsx"
import type { AgentBand } from "./domain/band-group.ts"
import { type AgentKey, isSameAgent } from "./domain/process-sheet-hand.ts"
import type { ProcessSheet, SheetBody, SheetStage, StageState } from "./domain/process-sheet.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { bandTailWordOf, sheetBandLabelOf } from "./domain/workflow-diagram-view.ts"
import { StageHandBody } from "./process-sheet-hand.tsx"
import styles from "./work-strip.module.css"

/** 状態の印は読み上げないので、隣に見えない語で置く。飛ばしたフェーズの語は名前の後ろに見せる。 */
const STATE_WORD = {
  done: "済み",
  skipped: "",
  current: "いま",
  asking: "答え待ち",
  stopped: "止めた",
  failed: "失敗",
  upcoming: "これから",
} satisfies Record<StageState, string>

export const NAME_LOOK = {
  done: { tone: "ink-soft", weight: "normal" },
  skipped: { tone: "ink-soft", weight: "normal" },
  current: { tone: "ink", weight: "bold" },
  asking: { tone: "ink", weight: "bold" },
  stopped: { tone: "ink", weight: "bold" },
  failed: { tone: "ink", weight: "bold" },
  upcoming: { tone: "ink-quiet", weight: "normal" },
} as const satisfies Record<StageState, { readonly tone: TextTone; readonly weight: TextWeight }>

/** 1つだけの担当の行で、状態の語を添える末尾の種類。ほかは行の印と所要が言う。 */
const TOLD_TAILS: ReadonlySet<AgentBand["tail"]["kind"]> = new Set([
  "failed",
  "stopped",
  "sentBack",
])

export function ProcessSheetBoard(props: {
  readonly sheet: ProcessSheet
  readonly steps: WorkStripSteps
}): ReactElement {
  const { sheet, steps } = props
  const { doneFold, loose } = sheet
  return (
    <>
      <ol className={styles["process-sheet"]} aria-label="フェーズ">
        {doneFold !== undefined && (
          <li className={styles["process-sheet-item"]} data-done-fold="true">
            <RowButton
              className={styles["process-sheet-row"]}
              hover="self"
              disclosure={{ kind: "expander", expanded: false }}
              onClick={steps.onExpandDone}
            >
              <RowFace
                state="done"
                name={`済んだ ${String(doneFold.count)} フェーズ`}
                by=""
                duration={doneFold.total}
              />
            </RowButton>
          </li>
        )}
        {sheet.stages.slice(doneFold?.count ?? 0).map((stage) => (
          <StageItem key={stage.key} stage={stage} steps={steps} />
        ))}
      </ol>
      {sheet.outside.length > 0 && (
        <section
          className={styles["process-sheet-outside"]}
          aria-label={sheet.planned ? "ワークプランの外" : "フェーズ以外の作業"}
        >
          {sheet.planned && (
            <Text
              element="p"
              size="label"
              tone="ink-quiet"
              weight="normal"
              className={styles["process-sheet-outside-head"]}
            >
              ワークプランの外
            </Text>
          )}
          <ol className={styles["process-sheet"]}>
            {sheet.outside.map((stage) => (
              <StageItem key={stage.key} stage={stage} steps={steps} />
            ))}
          </ol>
        </section>
      )}
      {loose !== undefined && <LooseSteps loose={loose} onExpandHand={steps.onExpandHand} />}
    </>
  )
}

/** 答え待ちのフェーズから、お伺いのカードへ移る口。 */
export function GoToInquiry(props: { readonly press: () => void }): ReactElement {
  return (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      className=""
      onClick={props.press}
    >
      お伺いへ
    </Button>
  )
}

export function LooseSteps(props: {
  readonly loose: NonNullable<ProcessSheet["loose"]>
  readonly onExpandHand: (key: string) => void
}): ReactElement {
  const { loose } = props
  return (
    <div className={styles["process-sheet-loose"]}>
      <Collapsible
        key={String(loose.open)}
        defaultOpen={loose.open}
        textSize="label"
        trigger={`フェーズの外の手順 ${String(loose.hand.total)}`}
      >
        <StageHandBody hand={loose.hand} label="フェーズの外" onExpand={props.onExpandHand} />
      </Collapsible>
    </div>
  )
}

export function StageMark(props: { readonly state: StageState }): ReactElement {
  const { state } = props
  return (
    <span className={styles["process-sheet-mark"]} data-state={state}>
      <span aria-hidden="true" className={styles["process-sheet-mark-shape"]}>
        {(state === "done" || state === "skipped") && <CheckIcon />}
        {(state === "current" || state === "asking") && (
          <span className={styles["process-sheet-dot"]} />
        )}
        {state === "stopped" && <span className={styles["process-sheet-square"]} />}
        {state === "failed" && <CloseIcon />}
        {state === "upcoming" && <span className={styles["process-sheet-ring"]} />}
      </span>
      {STATE_WORD[state] !== "" && (
        <VisuallyHidden element="span">{STATE_WORD[state]} </VisuallyHidden>
      )}
    </span>
  )
}

function StageItem(props: {
  readonly stage: SheetStage
  readonly steps: WorkStripSteps
}): ReactElement {
  const { stage, steps } = props
  const { body } = stage
  const pinned = body?.disclosure === "pinned"
  const face = (
    <RowFace
      state={stage.state}
      name={stage.name}
      by={pinned ? "" : stage.by}
      duration={stage.duration}
    />
  )
  return (
    <li
      className={styles["process-sheet-item"]}
      data-stage-key={stage.key}
      data-stage-state={stage.state}
    >
      {body === undefined || pinned ? (
        <div className={styles["process-sheet-row"]}>{face}</div>
      ) : (
        <RowButton
          className={styles["process-sheet-row"]}
          hover="self"
          disclosure={{ kind: "expander", expanded: body.disclosure === "opened" }}
          onClick={() => {
            if (body.disclosure === "opened") {
              steps.onCloseStage()
            } else {
              steps.onOpenStage(stage.key)
            }
          }}
        >
          {face}
        </RowButton>
      )}
      {body !== undefined && body.disclosure !== "closed" && (
        <StageBody stage={stage} body={body} steps={steps} />
      )}
    </li>
  )
}

function RowFace(props: {
  readonly state: StageState
  readonly name: string
  readonly by: string
  readonly duration: string
}): ReactElement {
  const { state } = props
  const look = NAME_LOOK[state]
  return (
    <>
      <StageMark state={state} />
      <span className={styles["process-sheet-name"]}>
        <Text element="span" size="secondary" tone={look.tone} weight={look.weight} className="">
          {props.name}
        </Text>
        {state === "skipped" && (
          <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
            （飛ばした）
          </Text>
        )}
        {props.by !== "" && (
          <Text
            element="span"
            size="secondary"
            tone="ink-quiet"
            weight="normal"
            className={styles["process-sheet-by"]}
          >
            {props.by}
          </Text>
        )}
      </span>
      <Text
        element="span"
        size="label"
        tone="ink-quiet"
        weight="normal"
        className={styles["process-sheet-time"]}
      >
        {props.duration}
      </Text>
    </>
  )
}

function StageBody(props: {
  readonly stage: SheetStage
  readonly body: SheetBody
  readonly steps: WorkStripSteps
}): ReactElement {
  const { stage, body, steps } = props
  const { hand } = body
  const [sole, ...others] = body.crew
  // 失敗へ着地した行はメインの手元を出しているので、1つだけの担当も押して戻せるバッジにする。
  const line =
    sole !== undefined && others.length === 0 && body.others === undefined && hand?.kind !== "main"
  return (
    <div className={styles["process-sheet-body"]}>
      {body.summary !== "" && (
        <Text
          element="p"
          size="secondary"
          tone="ink-soft"
          weight="normal"
          className={styles["process-sheet-summary"]}
        >
          {body.summary}
        </Text>
      )}
      {line && <SoleAgent band={sole} />}
      {!line && sole !== undefined && <Crew stageKey={stage.key} body={body} steps={steps} />}
      {hand !== undefined && (
        <StageHandBody
          hand={hand}
          label={hand.kind === "agent" ? hand.name : stage.name}
          onExpand={steps.onExpandHand}
        />
      )}
      {stage.state === "asking" && steps.inquiry.kind === "offered" && (
        <div>
          <GoToInquiry press={steps.inquiry.press} />
        </div>
      )}
    </div>
  )
}

/** 担当が1つだけの行の「役・モデル」。 */
function SoleAgent(props: { readonly band: AgentBand }): ReactElement {
  const { band } = props
  return (
    <p className={styles["process-sheet-agent"]} title={band.agentType}>
      {band.redo && <RedoMark />}
      <Text element="span" size="secondary" tone="ink-soft" weight="normal" className="">
        {band.name}
      </Text>
      {band.model !== "" && (
        <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
          {band.model}
        </Text>
      )}
      {TOLD_TAILS.has(band.tail.kind) && <TailWord band={band} />}
    </p>
  )
}

function Crew(props: {
  readonly stageKey: string
  readonly body: SheetBody
  readonly steps: WorkStripSteps
}): ReactElement {
  const { body, steps, stageKey } = props
  const { hand, others } = body
  const groupId = useId()
  const idOf = (agent: AgentKey): string => `${groupId}-${agent.run}-${String(agent.index)}`
  const othersId = `${groupId}-others`
  const group = useTabStopGroup({
    keys: [...body.crew.map(idOf), ...(others === undefined ? [] : [othersId])],
    ...(hand?.kind === "agent" ? { chosen: idOf(hand.owner) } : {}),
    axis: "horizontal",
    onMove: (id) => {
      const band = body.crew.find((candidate) => idOf(candidate) === id)
      if (band !== undefined) {
        steps.onAgentPress(band.run, band.index)
      }
    },
  })
  return (
    <div
      role="group"
      aria-label="担当"
      className={styles["process-sheet-crew"]}
      onKeyDown={group.onKeyDown}
      onFocus={group.onFocus}
      onBlur={group.onBlur}
    >
      {body.crew.map((band) => (
        <RowButton
          key={idOf(band)}
          id={idOf(band)}
          tabIndex={group.tabIndexOf(idOf(band))}
          className={styles["process-sheet-badge"]}
          hover="self"
          pressed={hand?.kind === "agent" && isSameAgent(hand.owner, band)}
          ariaLabel={sheetBandLabelOf(band)}
          title={[band.agentType ?? "", band.model].filter((part) => part !== "").join(" · ")}
          onClick={() => {
            steps.onAgentPress(band.run, band.index)
          }}
        >
          <BandMark state={band.state} />
          {band.redo && <RedoMark />}
          <Text element="span" size="label" tone="inherit" weight="normal" className="">
            {band.name}
          </Text>
          <TailWord band={band} />
        </RowButton>
      ))}
      {others !== undefined && (
        <RowButton
          id={othersId}
          tabIndex={group.tabIndexOf(othersId)}
          className={styles["process-sheet-badge"]}
          hover="self"
          onClick={() => {
            steps.onUnfoldStage(stageKey)
          }}
        >
          <Text element="span" size="label" tone="inherit" weight="normal" className="">
            ほか {String(others.count)} 件
          </Text>
          <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
            {others.counts.map((count) => count.label).join(" ")}
          </Text>
        </RowButton>
      )}
    </div>
  )
}

function TailWord(props: { readonly band: AgentBand }): ReactElement {
  const { tail } = props.band
  return (
    <Text element="span" size="label" tone={TAIL_TONE[tail.kind]} weight="normal" className="">
      {bandTailWordOf(tail)}
    </Text>
  )
}

function RedoMark(): ReactElement {
  return (
    <span aria-hidden="true" className={styles["agent-band-redo"]}>
      <ReturnIcon />
    </span>
  )
}
