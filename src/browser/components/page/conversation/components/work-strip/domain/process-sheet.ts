// 「手順」の面の縦の工程表を、ピルの下線の区間から導く。
// 行の状態・担当・手元と、どの行・畳み・手元が開いているかを、全部ここで決める。

import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { WorkStripSegment } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkStripResult } from "../../../../../../../shared/session/work-strip-status.ts"
import type {
  WorkflowRun,
  WorkflowRunAgent,
} from "../../../../../../../shared/session/workflow-run.ts"
import {
  formatMeasured,
  type MeasuredTime,
  totalOf,
} from "../../../../../../../shared/utils/elapsed-time.ts"
import { handOwnerOf } from "../../../../../../domain/lane-phase.ts"
import { phaseDurationTextOf } from "../../../../../../domain/phase-duration-text.ts"
import type { CurrentWorkStepGroup } from "../../../../../../features/current-work/current-work-step.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import { type AgentBand, bandGroupsOf, limitedBandsOf, type OthersBand } from "./band-group.ts"
import {
  type AgentKey,
  agentHandOf,
  isSameAgent,
  type MainHand,
  mainHandOf,
  type StageHand,
} from "./process-sheet-hand.ts"

/** `stopped`・`failed` は、止めた・失敗した依頼の今の行。 */
export type StageState =
  | "done"
  | "skipped"
  | "current"
  | "asking"
  | "stopped"
  | "failed"
  | "upcoming"

/**
 * 工程表1つ。`stages` はピルの下線の区間と同じ並び・数・`key`、`outside` は `phaseIds` で引けないエージェントの行。
 * `planned` はワークプランがあるか。`doneFold` は `stages` の先頭から `count` 行を畳んでいるあいだだけ持つ。
 * `loose` はどの行にも付かないメインの手順。
 */
export type ProcessSheet = {
  readonly planned: boolean
  readonly stages: readonly SheetStage[]
  readonly outside: readonly SheetStage[]
  readonly doneFold?: { readonly count: number; readonly total: string }
  readonly loose?: { readonly hand: MainHand; readonly open: boolean }
}

/** 行1つ。`by` は最後のエージェントの名札で、行の名前と同じなら空。`body` は中身のある行と今の行だけが持ち、無い行は押せない。 */
export type SheetStage = {
  readonly key: string
  readonly name: string
  readonly state: StageState
  readonly duration: string
  readonly by: string
  readonly body?: SheetBody
}

/** 開いた中身。`pinned` は今の行で、押して閉じられない。`others` は上限を超えた担当の「ほか n 件」。 */
export type SheetBody = {
  readonly disclosure: "closed" | "opened" | "pinned"
  readonly summary: string
  readonly crew: readonly AgentBand[]
  readonly others?: OthersBand
  readonly hand?: StageHand
}

/**
 * 工程表1つの開閉。`stage` は今の行のほかに開いた行で、`untouched` は面を開いてからどの行も押していない。
 * `unfolded` は「ほか n 件」を開いた行の鍵、`expandedHand` は全部を出した手元の鍵、`landsOnFailure` は失敗した手順を指して開いたか。
 */
export type SheetOpening = {
  readonly doneExpanded: boolean
  readonly stage:
    | { readonly kind: "untouched" }
    | { readonly kind: "none" }
    | { readonly kind: "stage"; readonly key: string }
  readonly agent?: AgentKey
  readonly unfolded: readonly string[]
  readonly expandedHand?: string
  readonly landsOnFailure: boolean
}

/**
 * 工程表の材料。`segments` は `asking` を答え待ち、`finished` を完了だけで数えた区間（止めた・失敗の依頼に今の区間を残す）。
 * `groups` は `currentWorkStepGroups` の並び。
 */
export type ProcessSheetSource = {
  readonly segments: readonly WorkStripSegment[]
  readonly result: WorkStripResult
  readonly recaps: ReadonlyMap<string, PhaseRecap>
  readonly groups: readonly CurrentWorkStepGroup[]
  readonly runs: readonly WorkflowRun[]
  readonly phaseIds: readonly string[]
  readonly models: readonly ModelEffortSupport[]
  readonly now: number
  readonly opening: SheetOpening
}

type CrewMember = {
  readonly band: AgentBand
  readonly agent: WorkflowRunAgent
  readonly ended: boolean
}

/** 開閉を決める前の行。`crew` は上限を掛ける前の担当。 */
type StageDraft = Pick<SheetStage, "key" | "name" | "state" | "duration" | "by"> & {
  readonly pinned: boolean
  readonly summary: string
  readonly crew: readonly CrewMember[]
  readonly groups: readonly CurrentWorkStepGroup[]
}

const NAME_SEPARATOR = "・"

/** 作業中にこの数以上の済んだ行が先頭から続いたら、1行に畳む。 */
const DONE_FOLD_FROM = 4

const UNKNOWN = { kind: "unknown" } as const satisfies MeasuredTime

/** ワークプランの無い依頼の、1つだけの行の名前。 */
const WHOLE_STAGE_NAME = "作業"

const NO_HEADING = { kind: "none" } as const satisfies CurrentWorkStepGroup["heading"]

const PINNED_STATES: ReadonlySet<StageState> = new Set(["current", "asking", "stopped", "failed"])

export function processSheetOf(source: ProcessSheetSource): ProcessSheet {
  const { segments, result, opening } = source
  const planned = segments.some((segment) => segment.phases.length > 0)
  const crews = crewsOf(source)
  const drafts = segments.map((segment, position) =>
    stageDraftOf(source, segment, crews.at(position)),
  )
  const claimed = new Set(drafts.flatMap((draft) => draft.groups.map((group) => group.key)))
  const looseGroups = source.groups.filter((group) => !claimed.has(group.key))

  const landed = opening.landsOnFailure
    ? drafts.find((draft) => draft.groups.some(hasFailedStep))
    : undefined
  const looseLanded =
    opening.landsOnFailure && landed === undefined && looseGroups.some(hasFailedStep)
  const openedKey =
    opening.stage.kind === "stage"
      ? opening.stage.key
      : opening.stage.kind === "untouched"
        ? landed?.key
        : undefined

  const fold =
    result === "done" || opening.doneExpanded ? undefined : doneFoldOf(segments, source.recaps)
  const doneFold =
    fold !== undefined &&
    drafts
      .slice(0, fold.count)
      .some((draft) => draft === landed || (draft.key === openedKey && hasContent(draft)))
      ? undefined
      : fold

  const stageOf = (draft: StageDraft): SheetStage =>
    openedStageOf(draft, source, {
      opened: draft.key === openedKey,
      landed: draft === landed && opening.stage.kind === "untouched",
    })
  return {
    planned,
    stages: drafts.map(stageOf),
    outside: crews.outside.map(stageOf),
    ...(doneFold === undefined ? {} : { doneFold }),
    ...(looseGroups.length === 0
      ? {}
      : {
          loose: {
            hand: mainHandOf(
              LOOSE_HAND_KEY,
              looseGroups,
              looseLanded || opening.expandedHand === LOOSE_HAND_KEY,
            ),
            open: looseLanded,
          },
        }),
  }
}

const LOOSE_HAND_KEY = "main-loose"

/** 失敗した手順のある群か。「失敗した手順を見る」で開いたときの着地先になる。 */
export function hasFailedStep(group: CurrentWorkStepGroup): boolean {
  return group.steps.some((step) => step.failure.kind === "failed")
}

function hasContent(draft: StageDraft): boolean {
  return draft.crew.length > 0 || draft.groups.length > 0 || draft.summary !== ""
}

/** 先頭から {@link DONE_FOLD_FROM} 個以上続く済んだ行の数と計。計は全部測れたときだけで、ほかは空。 */
function doneFoldOf(
  segments: readonly WorkStripSegment[],
  recaps: ReadonlyMap<string, PhaseRecap>,
): ProcessSheet["doneFold"] {
  const firstOpen = segments.findIndex((segment) => segment.state !== "done")
  const count = firstOpen < 0 ? segments.length : firstOpen
  if (count < DONE_FOLD_FROM) {
    return undefined
  }
  const total = totalOf(segments.slice(0, count).map((segment) => stageMeasuredOf(segment, recaps)))
  return { count, total: total.kind === "known" ? formatMeasured(total) : "" }
}

/** 行の所要。1フェーズの行はそのフェーズの所要、並列の行はメンバー全部が測れたときの最大で、1つでも測れなければ不明。 */
function stageMeasuredOf(
  segment: WorkStripSegment,
  recaps: ReadonlyMap<string, PhaseRecap>,
): MeasuredTime {
  const durations = segment.phases.map((phase) => recaps.get(phase.recapKey)?.duration ?? UNKNOWN)
  const known = durations.flatMap((duration) =>
    duration.kind === "known" ? [duration.milliseconds] : [],
  )
  return known.length === durations.length && known.length > 0
    ? { kind: "known", milliseconds: Math.max(...known) }
    : UNKNOWN
}

function stageDraftOf(
  source: ProcessSheetSource,
  segment: WorkStripSegment,
  crew: StageCrew,
): StageDraft {
  const { phases } = segment
  const whole = phases.length === 0
  const name = whole ? WHOLE_STAGE_NAME : phases.map((phase) => phase.name).join(NAME_SEPARATOR)
  const skipped = !whole && phases.every((phase) => phase.skipped)
  const state = stageStateOf(segment, skipped, source.result)
  return {
    key: segment.key,
    name,
    state,
    duration: phaseDurationTextOf({
      state: state === "stopped" || state === "failed" ? "done" : segment.state,
      skipped,
      duration: stageMeasuredOf(segment, source.recaps),
    }),
    by: crew.by === name ? "" : crew.by,
    pinned: whole || PINNED_STATES.has(state),
    summary: phases
      .filter((phase) => phase.state === "done")
      .map((phase) => source.recaps.get(phase.recapKey)?.summary ?? "")
      .filter((summary) => summary !== "")
      .join("\n"),
    crew: crew.members,
    groups: whole ? source.groups : ownedGroupsOf(segment, name, source.groups),
  }
}

function stageStateOf(
  segment: WorkStripSegment,
  skipped: boolean,
  result: WorkStripResult,
): StageState {
  if (segment.state === "done") {
    return skipped ? "skipped" : "done"
  }
  return segment.state === "current" && (result === "stopped" || result === "failed")
    ? result
    : segment.state
}

/** 区間のフェーズで始まった手順の群。小見出しは、行の名前と違うとき（並列のメンバー）だけ、そのメンバーの名前にする。 */
function ownedGroupsOf(
  segment: WorkStripSegment,
  stageName: string,
  groups: readonly CurrentWorkStepGroup[],
): readonly CurrentWorkStepGroup[] {
  return groups.flatMap((group): readonly CurrentWorkStepGroup[] => {
    if (group.heading.kind === "none") {
      return []
    }
    const { phaseIndexes } = group.heading
    const members = segment.phases.filter((phase) => phaseIndexes.includes(phase.index))
    if (members.length === 0) {
      return []
    }
    const label = members.map((phase) => phase.name).join(NAME_SEPARATOR)
    return [
      {
        ...group,
        heading:
          label === stageName ? NO_HEADING : { kind: "phase", spanName: "", label, phaseIndexes },
      },
    ]
  })
}

/** 行の担当。`by` は、担当がよその行に付いた範囲の中の行でも、その群の名札になる。 */
type StageCrew = { readonly members: readonly CrewMember[]; readonly by: string }

/**
 * 実行ごとの群を1つの行だけに付ける。付ける行は、受け持つ範囲のうち始まった最後の行で、どれも始まっていなければ先頭。
 * 同じ行の群は実行の順に続け、`phaseIds` で引けない群は同じフェーズなら実行をまたいで1行にする。
 */
function crewsOf(source: ProcessSheetSource): {
  readonly at: (position: number) => StageCrew
  readonly outside: readonly StageDraft[]
} {
  const planned = source.segments.filter((segment) => segment.phases.length > 0)
  const stageAt = new Map(
    planned.flatMap((segment, position) =>
      segment.phases.map((phase) => [phase.index, position] as const),
    ),
  )
  const groups = source.runs.flatMap((run) => {
    const built = bandGroupsOf({
      run,
      phaseIds: source.phaseIds,
      stageAt,
      planned,
      models: source.models,
      now: source.now,
    })
    return built.groups.map((group) => ({
      key: group.key,
      name: built.appended.find((stage) => stage.key === group.key)?.name ?? "",
      first: group.first,
      end: group.first + group.span,
      members: group.bands.flatMap((band): readonly CrewMember[] => {
        const agent = run.agents.find((candidate) => candidate.index === band.index)
        return agent === undefined ? [] : [{ band, agent, ended: run.ended }]
      }),
    }))
  })
  const mapped = groups
    .filter((group) => group.first < planned.length)
    .map((group) => {
      const started = planned
        .slice(group.first, group.end)
        .findLastIndex((segment) => segment.state !== "upcoming")
      return { ...group, home: group.first + Math.max(0, started) }
    })
  const unmapped = groups.filter((group) => group.first >= planned.length)
  return {
    at: (position) => {
      const members = mapped
        .filter((group) => group.home === position)
        .flatMap((group) => group.members)
      const covering = mapped
        .filter((group) => group.first <= position && position < group.end)
        .flatMap((group) => group.members)
      return { members, by: (members.at(-1) ?? covering.at(-1))?.band.name ?? "" }
    },
    outside: [...new Set(unmapped.map((group) => group.key))].map((key) => {
      const same = unmapped.filter((group) => group.key === key)
      return outsideDraftOf(
        `outside-${key}`,
        same[0]?.name ?? "",
        same.flatMap((group) => group.members),
      )
    }),
  }
}

function outsideDraftOf(key: string, name: string, crew: readonly CrewMember[]): StageDraft {
  const by = crew.at(-1)?.band.name ?? ""
  const state = outsideStateOf(crew)
  return {
    key,
    name,
    state,
    duration: "",
    by: by === name ? "" : by,
    pinned: state === "current",
    summary: "",
    crew,
    groups: [],
  }
}

/** 走っているか待ちがあれば今の行。無ければ最後のエージェントの終わり方。 */
function outsideStateOf(crew: readonly CrewMember[]): StageState {
  if (crew.some(({ band }) => band.state === "running" || band.state === "waiting")) {
    return "current"
  }
  const last = crew.at(-1)?.band.state
  return last === "failed" || last === "stopped" ? last : "done"
}

function openedStageOf(
  draft: StageDraft,
  source: ProcessSheetSource,
  place: { readonly opened: boolean; readonly landed: boolean },
): SheetStage {
  const { key, name, state, duration, by } = draft
  const row = { key, name, state, duration, by }
  if (!draft.pinned && !hasContent(draft)) {
    return row
  }
  const { bands, others } = limitedBandsOf(
    draft.crew.map((member) => member.band),
    source.opening.unfolded.includes(key),
  )
  const hand = stageHandOf(draft, source, place.landed)
  return {
    ...row,
    body: {
      disclosure: draft.pinned ? "pinned" : place.opened ? "opened" : "closed",
      summary: draft.summary,
      crew: bands,
      ...(others === undefined ? {} : { others }),
      ...(hand === undefined ? {} : { hand }),
    },
  }
}

/** 手元の持ち主は、担当のいる行では選んだエージェント、無ければ {@link handOwnerOf}。失敗へ着地した行（`landed`）は、担当を選ぶまでメインの手順の全件。 */
function stageHandOf(
  draft: StageDraft,
  source: ProcessSheetSource,
  landed: boolean,
): StageHand | undefined {
  const { agent, expandedHand } = source.opening
  const chosen =
    agent === undefined ? undefined : draft.crew.find((member) => isSameAgent(member.band, agent))
  const owner = chosen ?? (landed ? undefined : handOwnerOf(draft.crew))
  if (owner !== undefined) {
    return agentHandOf(owner.band, owner.agent, {
      now: source.now,
      ...(expandedHand === undefined ? {} : { expandedHand }),
    })
  }
  const key = `main-${draft.key}`
  return draft.groups.length === 0
    ? undefined
    : mainHandOf(key, draft.groups, landed || expandedHand === key)
}
