// セッションの記録を、メインビューに時系列で流す記録（`MainViewEntry`）へ変える。
// セッションの状態から導くだけで、別の状態は持たない。

import { reportChecksView } from "../../../shared/report/report-check-view.ts"
import {
  staticReportComponents,
  writtenReportView,
} from "../../../shared/report/report-static-component-list.ts"
import { tidyKeyFigures } from "../../../shared/report/report-tidy.ts"
import { NO_REPORT_VERIFICATION } from "../../../shared/report/report-verification.ts"
import { advanceLaneTrail } from "../../../shared/session/lane-work-plan.ts"
import type { LaneTaskId } from "../../../shared/session/lane.ts"
import { finishedPhaseDuration, phaseDurations } from "../../../shared/session/phase-duration.ts"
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
import { changedFilesView } from "../report/changed-file-section.ts"
import { sectionDrawsAnything } from "../report/drawn-entry-markdown.ts"
import { phaseTimesView } from "../report/report-phase-time.ts"
import { a2uiReportView } from "./a2ui-report-view.ts"
import type { MainViewEntry, MainViewReportRegions } from "./main-view-shape.ts"
import { reportDrawnPieces } from "./report-drawn-piece-set.ts"
import {
  advanceTurnContext,
  bashCommandDuration,
  bashCommandRuns,
  EMPTY_TURN_CONTEXT,
  lastBashOf,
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
  for (const record of state.records) {
    settled.push(...entriesOf(record, context))
    context = advanceTurnContext(context, record)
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

/** 記録1件の変換が頼る、前の記録から持ち回した値（記録の参照。無ければ `none`）。 */
type EntryDependency = SessionRecord | "none"

type RememberedEntries = {
  readonly dependencies: readonly EntryDependency[]
  readonly entries: readonly MainViewEntry[]
}

const ENTRIES_BY_RECORD = new WeakMap<SessionRecord, RememberedEntries>()

/** 記録1件の変換。記録も頼る値も変わっていなければ、前と同じ配列（同じ参照の要素）を返す。 */
function entriesOf(record: SessionRecord, context: TurnContext): readonly MainViewEntry[] {
  const dependencies = dependenciesOf(record, context)
  const remembered = ENTRIES_BY_RECORD.get(record)
  if (
    remembered !== undefined &&
    remembered.dependencies.length === dependencies.length &&
    remembered.dependencies.every((dependency, index) => dependency === dependencies[index])
  ) {
    return remembered.entries
  }
  const entries = toMainViewEntries(record, context)
  ENTRIES_BY_RECORD.set(record, { dependencies, entries })
  return entries
}

function dependenciesOf(record: SessionRecord, context: TurnContext): readonly EntryDependency[] {
  if (record.kind === "work-plan") {
    return [context.plan]
  }
  if (record.kind === "lane-work-plan") {
    return [context.lanes.get(record.lane.taskId)?.record ?? "none", context.plan]
  }
  if (record.kind === "report") {
    return [
      ...record.checks.map((check) => lastBashOf(context, check.command)),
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
function toMainViewEntries(record: SessionRecord, context: TurnContext): readonly MainViewEntry[] {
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
    return laneShiftEntries(record, context)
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
    const shift = phaseShiftOf(latestWorkPlanOf(context), record)
    if (shift.finished.kind === "none") {
      return []
    }
    const { label } = shift.finished
    const duration = finishedPhaseDuration(
      advanceWorkPlanTrail(context.trail, record),
      label,
      record.time,
    )
    return [{ kind: "phase-shift", record, shift, duration }]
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
        changeSummary: record.changeSummary,
      },
    ]
  }
  if (record.kind === "detail") {
    return [{ kind: "detail", markdown: record.markdown, origin: { kind: "detail", record } }]
  }
  // `question` / `turn-failure` / `turn-interrupted` は `MainViewEntry` と同じ形なのでそのまま通す。
  if (record.kind !== "tool") {
    return [record]
  }
  return [{ kind: "tool", name: record.name, input: record.input, status: record.status }]
}

function laneShiftEntries(
  record: Extract<SessionRecord, { readonly kind: "lane-work-plan" }>,
  context: TurnContext,
): readonly MainViewEntry[] {
  const { taskId } = record.lane
  const previous = context.lanes.get(taskId)
  const shift = phaseShiftOf(
    previous === undefined ? { kind: "none" } : workPlanOf(previous.record),
    record,
  )
  if (shift.finished.kind === "none") {
    return []
  }
  const trail = advanceLaneTrail(previous?.trail ?? EMPTY_WORK_PLAN_TRAIL, record, taskId)
  return [
    {
      kind: "phase-shift",
      record,
      shift,
      duration: finishedPhaseDuration(trail, shift.finished.label, record.time),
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

/**
 * `report` の引数を欄に組む。節は `components` から導く（`drawnReportOf`）。
 * 面（`a2ui`）には頭を結論・数のカード・合図の行（`checks`）・フェーズごとの所要時間と変更したファイル（`status`・`finalStatus`）に分けた値と、お願い（`favor`）も載せる。
 * 図は見出しの無い先頭の節として描き、図の番号は本文の図と通しで振られる。図が無ければ何も描かない。
 * フェーズごとの所要時間は最終のときの頭にだけ、同じ依頼のワークプランの記録（止めて再開した依頼の記録も引き継ぐ。{@link phaseDurations}）と `report` の `workPlanClosing` から描く。
 * `favor` の `id` は `favor-<toolUseId>` で、合図の行の総括行にある印がそこへ飛ぶ。
 * 中身の無い節は欄にしない。
 * `conclusion` は、`task` のあるレポートでは `conclusion`、無いレポートでは `conclusion-lead` の値になる（`task` そのものは本文に組まない）。
 *
 * 節の並びはここで整形する（`tidyReportOutline`。記録は引数のまま持ち、描くたびに導く）。
 */
function reportRegionsOf(
  report: Extract<SessionRecord, { readonly kind: "report" }>,
  context: TurnContext,
): MainViewReportRegions {
  const favorId = `favor-${report.toolUseId}`
  const leadKind = report.task.kind === "task" ? "conclusion" : "conclusion-lead"
  const checks = reportChecksView(
    report.checks,
    (command) => bashCommandDuration(context, command),
    isBlankText(report.favor) ? { kind: "none" } : { kind: "favor", id: favorId },
    (command) => bashCommandRuns(context, command),
  )
  const phaseRows = phaseDurations(context.trail, report.time, report.workPlanClosing)
  const { drawn, layout, imageSource } = reportDrawnPieces(report)
  const sections = drawn.sections.filter((section) => section.role !== "retrospective")
  return {
    kind: "regions",
    sections: sections.flatMap((section, id) => {
      const values = layout.values[id]
      return values === undefined || !sectionDrawsAnything(section.section, values)
        ? []
        : [{ id, heading: section.heading.trim() }]
    }),
    a2ui: a2uiReportView(
      staticReportComponents(report.components).components,
      writtenReportView(report.components, "operable"),
      drawn,
      layout,
      imageSource,
      {
        lead: isBlankText(report.conclusion)
          ? { kind: "none" }
          : { kind: leadKind, text: report.conclusion },
        keyFigures: tidyKeyFigures(report.keyFigures, report.checks),
        checks,
        status: {
          phaseTimes: { kind: "none" },
          changedFiles: { kind: "none" },
          verification: NO_REPORT_VERIFICATION,
        },
        finalStatus: {
          phaseTimes: phaseTimesView(phaseRows),
          changedFiles: changedFilesView(report.changeSummary),
          verification: report.verification,
          ...(report.map === undefined ? {} : { map: report.map }),
        },
      },
      { id: favorId, text: report.favor },
    ),
  }
}
