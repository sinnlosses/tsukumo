// セッションの記録を、メインビューに時系列で流す記録（`MainViewEntry`）へ変える。
// セッションの状態から導くだけで、別の状態は持たない。

import { advanceLaneTrail } from "../../../shared/session/lane-work-plan.ts"
import type { LaneTaskId } from "../../../shared/session/lane.ts"
import { finishedPhaseDuration } from "../../../shared/session/phase-duration.ts"
import { reportTimingFrom } from "../../../shared/session/report-timing.ts"
import { recordTimeAt, type SessionRecord } from "../../../shared/session/session-record.ts"
import type { SessionState } from "../../../shared/session/session-state.ts"
import { workPlanOf } from "../../../shared/session/work-plan-fold.ts"
import { phaseShiftOf } from "../../../shared/session/work-plan-shift.ts"
import {
  advanceWorkPlanTrail,
  EMPTY_WORK_PLAN_TRAIL,
} from "../../../shared/session/work-plan-trail.ts"
import { type LatestWorkPlan, plannedPhasesOf } from "../../../shared/session/work-plan.ts"
import { isBlankText } from "../../../shared/utils/blank-text.ts"
import type { MainViewEntry, MainViewReportRegions, RecordPosition } from "./main-view-shape.ts"
import { reportRegionsFrom } from "./report-region-set.ts"
import {
  advanceTurnContext,
  EMPTY_TURN_CONTEXT,
  latestWorkPlanOf,
  type TurnContext,
} from "./turn-context.ts"

/**
 * メインビューに渡す記録。
 * 書きかけの本文を末尾に足すので、描く部品はそのままリアルタイムの表示になる（完成した本文が来た時点で確定した記録の側へ移る）。
 * `tool` の記録も渡す（ステップの `actions` に入る）が、描く側はそこから描かない。
 */
export function mainViewEntries(state: SessionState): readonly MainViewEntry[] {
  const settled: MainViewEntry[] = []
  let context: TurnContext = EMPTY_TURN_CONTEXT
  let position: RecordPosition = 0
  for (const record of state.records) {
    settled.push(...entriesOf(record, position, context))
    context = advanceTurnContext(context, record)
    position = record.kind === "request" ? 0 : position + 1
  }
  return isBlankText(state.partialUtterance)
    ? settled
    : [
        ...settled,
        {
          kind: "detail",
          markdown: state.partialUtterance,
          origin: { kind: "partial-utterance" },
        },
      ]
}

/** 記録1件の変換が頼る、記録の外の値（やり取りの中の位置と、前の記録から持ち回した記録の参照。無ければ `none`）。 */
type EntryDependency = RecordPosition | SessionRecord | "none"

type RememberedEntries = {
  readonly dependencies: readonly EntryDependency[]
  readonly entries: readonly MainViewEntry[]
}

const ENTRIES_BY_RECORD = new WeakMap<SessionRecord, RememberedEntries>()

/** 記録1件の変換。記録も頼る値も変わっていなければ、前と同じ配列（同じ参照の要素）を返す。 */
function entriesOf(
  record: SessionRecord,
  position: RecordPosition,
  context: TurnContext,
): readonly MainViewEntry[] {
  const dependencies = dependenciesOf(record, position, context)
  const remembered = ENTRIES_BY_RECORD.get(record)
  if (
    remembered !== undefined &&
    remembered.dependencies.length === dependencies.length &&
    remembered.dependencies.every((dependency, index) => dependency === dependencies[index])
  ) {
    return remembered.entries
  }
  const entries = toMainViewEntries(record, position, context)
  ENTRIES_BY_RECORD.set(record, { dependencies, entries })
  return entries
}

function dependenciesOf(
  record: SessionRecord,
  position: RecordPosition,
  context: TurnContext,
): readonly EntryDependency[] {
  if (record.kind === "detail") {
    return [position]
  }
  if (record.kind === "work-plan") {
    return [position, context.plan]
  }
  if (record.kind === "lane-work-plan") {
    return [position, context.lanes.get(record.lane.taskId)?.record ?? "none", context.plan]
  }
  if (record.kind === "report") {
    return [
      ...record.checks.map((check) => context.bashTally.get(check.command)?.last ?? "none"),
      ...context.trail.carried.flatMap((stretch) => stretch.plans),
      ...context.trail.plans,
    ]
  }
  return []
}

/**
 * `SessionRecord` 1件をメインビューに出す形へ変える（出さないものは空で返す）。
 *
 * `speech` は落とす（セリフは吹き出しだけに出し、レポートに混ぜない）。脇の話への答えのセリフだけは、補足メッセージの欄に出すので `aside-answer` にする。
 * ターンの通し番号は `request` の記録が持っているので、何を落としても番号はずれない。
 *
 * `lanes-carried` も落とす（持ち越したレーンは「手順」の面とピルが描く）。
 * `compact-boundary` も落とす（圧縮の区切りは雑談のログだけに出す）。`reaction` も落とす（会話の流れの行だけに出す）。`conversation-renewed` も落とす。`turn-interrupted` は止めた印として通す。
 *
 * `work-plan` は、フェーズが移ったときだけ `phase-shift` にする。
 * `lane-work-plan` は、同じレーンの前の記録からフェーズが移ってまとめがあるときだけ、レーンの印つきの `phase-shift` にする。
 *
 * `tool` は `toolUseId` / `nested`（突き合わせにしか使わない内部の付随情報）を落とす（メインビューの部品が見てよいのは名前・入力・結果だけ）。
 */
function toMainViewEntries(
  record: SessionRecord,
  position: RecordPosition,
  context: TurnContext,
): readonly MainViewEntry[] {
  if (record.kind === "speech") {
    return record.answersAside ? [{ kind: "aside-answer", text: record.text }] : []
  }
  if (
    record.kind === "compact-boundary" ||
    record.kind === "reaction" ||
    record.kind === "lanes-carried" ||
    record.kind === "conversation-renewed"
  ) {
    return []
  }
  if (record.kind === "lane-work-plan") {
    return laneShiftEntries(record, position, context)
  }
  if (record.kind === "aside") {
    return [
      {
        kind: "aside",
        text: record.text,
        ...(record.target === undefined ? {} : { target: record.target }),
      },
    ]
  }
  if (record.kind === "work-plan") {
    const { finished } = phaseShiftOf(latestWorkPlanOf(context), record)
    if (finished.kind === "none") {
      return []
    }
    const duration = finishedPhaseDuration(
      advanceWorkPlanTrail(context.trail, record),
      finished.label,
      record.time,
    )
    return [{ kind: "phase-shift", position, finished, duration }]
  }
  if (record.kind === "request") {
    const at = recordTimeAt(record.time)
    return [
      {
        kind: "request",
        turnId: record.turnId,
        text: record.text,
        images: record.images,
        documents: record.documents,
        ...(at === undefined ? {} : { at }),
      },
    ]
  }
  if (record.kind === "report") {
    return [
      {
        kind: "report",
        toolUseId: record.toolUseId,
        regions: reportRegionsOf(record, context),
        conclusion: record.conclusion,
        task: record.task,
        sessionRemaining: record.sessionRemaining,
        turnTitle: record.turnTitle,
        changeSummary: record.changeSummary,
      },
    ]
  }
  if (record.kind === "detail") {
    return [{ kind: "detail", markdown: record.markdown, origin: { kind: "detail", position } }]
  }
  // `question` / `turn-failure` / `turn-interrupted` は `MainViewEntry` と同じ形なのでそのまま通す。
  if (record.kind !== "tool") {
    return [record]
  }
  return [{ kind: "tool", name: record.name, input: record.input, status: record.status }]
}

function laneShiftEntries(
  record: Extract<SessionRecord, { readonly kind: "lane-work-plan" }>,
  position: RecordPosition,
  context: TurnContext,
): readonly MainViewEntry[] {
  const { taskId } = record.lane
  const previous = context.lanes.get(taskId)
  const { finished } = phaseShiftOf(
    previous === undefined ? { kind: "none" } : workPlanOf(previous.record),
    record,
  )
  if (finished.kind === "none") {
    return []
  }
  const trail = advanceLaneTrail(previous?.trail ?? EMPTY_WORK_PLAN_TRAIL, record, taskId)
  return [
    {
      kind: "phase-shift",
      position,
      finished,
      duration: finishedPhaseDuration(trail, finished.label, record.time),
      lane: { taskId, edge: laneEdgeOf(latestWorkPlanOf(context), taskId) },
    },
  ]
}

/** メインのワークプランの並列の群の中で、レーンのタスクが先頭なら実線、2番目以降なら点線。群に引けなければ実線。 */
function laneEdgeOf(main: LatestWorkPlan, taskId: LaneTaskId): "solid" | "dotted" {
  if (main.kind !== "planned") {
    return "solid"
  }
  const phases = plannedPhasesOf(main)
  const own = phases.find((phase) => main.phaseIds[phase.index] === taskId)
  if (own === undefined) {
    return "solid"
  }
  const group = phases.filter((phase) => phase.entry === own.entry)
  return group.indexOf(own) === 0 ? "solid" : "dotted"
}

/** 会話の画面の本文の欄。所要時間と検証の回数は、同じ依頼の手前の記録から数える。 */
function reportRegionsOf(
  report: Extract<SessionRecord, { readonly kind: "report" }>,
  context: TurnContext,
): MainViewReportRegions {
  return reportRegionsFrom(
    report,
    reportTimingFrom(report, context.trail, context.bashTally),
    {
      kind: "shelved",
      toolUseId: report.toolUseId,
      sizes: report.imageSizes,
      unshelved: report.unshelvedImages,
    },
    `favor-${report.toolUseId}`,
  )
}
