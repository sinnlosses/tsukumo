// ワークプランの記録の並び（止めて再開した依頼をまたいでつないだもの）から、フェーズごとの所要時間を求める決まり。

import { groupBy } from "remeda"

import { type MeasuredTime, sumOf, totalOf } from "../utils/elapsed-time.ts"
import { type RecordTime, recordTimeAt, type SessionRecord } from "./session-record.ts"
import {
  phaseLabel,
  type PhaseNumber,
  phaseNumberOf,
  phaseOrdinalText,
} from "./work-plan-phase-number.ts"
import type { WorkPlanStretch, WorkPlanTrail } from "./work-plan-trail.ts"
import {
  finishedPhaseCount,
  type PlannedPhase,
  plannedPhasesOf,
  type WorkPlanClosing,
} from "./work-plan.ts"

/**
 * 時間を出さない理由。`none` は理由が無い（測れたか、測れなかった「不明」）。
 * `not-started` は止めて終えた依頼で後のフェーズを呼ばなかったフェーズ、`skipped` は要らず飛ばしたフェーズ。どちらも `duration` は `unknown`。
 */
export type PhaseAbsence = "none" | "not-started" | "skipped"

/** フェーズ1つの所要時間。`label` はフェーズの見出しの字（「2/4 フェーズの名前」）、`start` は依頼の頭からの開始。 */
export type PhaseDuration = {
  readonly label: string
  readonly start: MeasuredTime
  readonly duration: MeasuredTime
  readonly absence: PhaseAbsence
}

/**
 * 帯と一覧の1行ぶん。フェーズの行か、並列のフェーズの行。
 * 並列のフェーズの行の `label` は「並列 2–3」、`start` と `wall` は並列のフェーズの壁時計の開始と所要、`phases` は中のフェーズ。
 */
export type PhaseTimeRow =
  | ({ readonly kind: "phase" } & PhaseDuration)
  | {
      readonly kind: "parallel"
      readonly label: string
      readonly start: MeasuredTime
      readonly wall: MeasuredTime
      readonly absence: PhaseAbsence
      readonly phases: readonly PhaseDuration[]
    }

type WorkPlanRecord = Extract<SessionRecord, { readonly kind: "work-plan" }>

/**
 * 記録の並び `trail` から、今の依頼の最後のフェーズの並びのフェーズごとの所要時間。今の依頼にワークプランが無ければ空。
 *
 * フェーズの区間は、そのフェーズが今のフェーズの集合に入った記録の時刻から、集合を出た記録の時刻（全部済みも含む）まで。
 * 並列のフェーズの中のフェーズは並列のフェーズに入った時刻から一斉に始まり、それぞれ自分が済んだ時刻で終わるので、重なって走ったフェーズもそれぞれの所要が出る。
 * 並列のフェーズの行の `wall` は、今の要素がその並列のフェーズだった区間（壁時計）。
 * 今の依頼で最後まで今だったフェーズは `closedAt` で、引き継いだ区間で最後まで今だったフェーズはその区間の `closedAt` で閉じる。
 * 同じフェーズに2回入ったら区間を足すので、止めて再開したフェーズは前後の区間の和になり、あいだの待ちは入らない。
 * `start` は待ちを抜いた時間の軸で、前の区間の長さの和にその区間の中の開始を足した位置。
 * フェーズは名前と、同じ名前のフェーズの中で何番目かで追い、並列のフェーズは中のフェーズの名前の並びで追うので、
 * 組み替えても並びに残ったフェーズの時間は引き継がれ、並びから消えたフェーズは出さない。
 *
 * 時間を出さないフェーズは `duration` が `unknown` で、理由を `absence` に持つ。
 * `skipped`: 最後の記録の `skippedPhases` のフェーズ（区間が測れていても）。
 * `not-started`: `closing` が `stopped` で、引き継いだ区間を含めて一度も今のフェーズにならず、最後の記録で済んでいないフェーズ。
 * `none` の `unknown`: 一度も今のフェーズにならなかったフェーズのうち上のどちらでもないもの、端が `restored` の区間を含むフェーズ、
 * 並び全体の最初の記録が途中の位置で始まったときに今だったフェーズと並列のフェーズ（始まりがこの並びの外にあって測れない。`startsAtFirstRecord` の並びは除く）。
 * 並列のフェーズの行は、中のフェーズが全部 `not-started` なら `not-started`、全部 `skipped` なら `skipped`。
 */
export function phaseDurations(
  trail: WorkPlanTrail,
  closedAt: RecordTime,
  closing: WorkPlanClosing,
): readonly PhaseTimeRow[] {
  return rowsOf(trail, closedAt, (phase, entered) => absenceOf(phase, entered, closing))
}

/**
 * フェーズの見出し `label` のフェーズの所要（{@link phaseDurations} と同じ求め方で、飛ばしたフェーズも区間の長さを返す。並列のフェーズの中のフェーズも探す）。
 * そのフェーズが最後のフェーズの並びに無ければ `unknown`。
 */
export function finishedPhaseDuration(
  trail: WorkPlanTrail,
  label: string,
  closedAt: RecordTime,
): MeasuredTime {
  return (
    rowsOf(trail, closedAt, () => "none")
      .flatMap((row) => (row.kind === "phase" ? [row] : row.phases))
      .find((found) => found.label === label)?.duration ?? UNKNOWN
  )
}

/**
 * フェーズの `key`（{@link PlannedPhase}）から、そのフェーズの所要を引く関数（{@link phaseDurations} と同じ求め方）。
 * 今のフェーズは `closedAt` までの経過になる。
 */
export function phaseDurationOf(
  trail: WorkPlanTrail,
  closedAt: RecordTime,
): (key: string) => MeasuredTime {
  const timingOf = timingsOf(trail, closedAt, currentPhaseKeysOf)
  return (key) => timingOf(key).duration
}

type AbsenceOf = (phase: PlannedPhase, entered: boolean) => PhaseAbsence

function rowsOf(
  trail: WorkPlanTrail,
  closedAt: RecordTime,
  absenceFor: AbsenceOf,
): readonly PhaseTimeRow[] {
  const last = trail.plans.at(-1)
  if (last === undefined) {
    return []
  }
  const phaseTiming = timingsOf(trail, closedAt, currentPhaseKeysOf)
  const groupTiming = timingsOf(trail, closedAt, currentGroupKeysOf)
  const phases = plannedPhasesOf(last)
  const rowOf = (phase: PlannedPhase): PhaseDuration => {
    const { start, duration, entered } = phaseTiming(phase.key)
    const absence = absenceFor(phase, entered)
    return {
      label: phaseLabel({
        kind: "phase",
        indexes: [phase.index],
        count: phases.length,
        name: phase.name,
        range: last.delegatedRange,
      }),
      start,
      duration: absence === "none" ? duration : UNKNOWN,
      absence,
    }
  }
  return last.phases.flatMap((entry, position): readonly PhaseTimeRow[] => {
    const members = phases.filter((phase) => phase.entry === position)
    if (typeof entry === "string") {
      return members.map((phase) => ({ kind: "phase", ...rowOf(phase) }))
    }
    const inner = members.map(rowOf)
    const absence = groupAbsenceOf(inner)
    const { start, wall } = wallOf(groupTiming(groupKeyOf(entry)))
    return [
      {
        kind: "parallel",
        label: parallelLabel(
          phaseNumberOf(
            last.delegatedRange,
            members.map((phase) => phase.index),
            phases.length,
          ),
        ),
        start,
        wall: absence === "none" ? wall : UNKNOWN,
        absence,
        phases: inner,
      },
    ]
  })
}

const UNKNOWN = { kind: "unknown" } as const satisfies MeasuredTime

const ZERO = { kind: "known", milliseconds: 0 } as const satisfies MeasuredTime

type Timing = {
  readonly start: MeasuredTime
  readonly duration: MeasuredTime
}

/** `entered` は、いずれかの区間で一度でも今のフェーズになったか。 */
type EnteredTiming = Timing & { readonly entered: boolean }

function absenceOf(phase: PlannedPhase, entered: boolean, closing: WorkPlanClosing): PhaseAbsence {
  if (phase.skipped) {
    return "skipped"
  }
  return !entered && phase.state !== "done" && closing === "stopped" ? "not-started" : "none"
}

function groupAbsenceOf(inner: readonly PhaseDuration[]): PhaseAbsence {
  const first = inner[0]?.absence ?? "none"
  return inner.every((phase) => phase.absence === first) ? first : "none"
}

type Stint = Timing & { readonly key: string }

function wallOf({ start, duration }: Timing): {
  readonly start: MeasuredTime
  readonly wall: MeasuredTime
} {
  return { start, wall: duration }
}

/**
 * `keysOf` が記録ごとに返す今の鍵の集合から、鍵ごとの開始と、区間を足した所要を引く関数。
 * 区間は依頼ごと（引き継いだ区間と今の依頼）に数え、区間をまたいで鍵の出入りを続けない。
 */
function timingsOf(
  trail: WorkPlanTrail,
  closedAt: RecordTime,
  keysOf: (record: WorkPlanRecord) => ReadonlySet<string>,
): (key: string) => EnteredTiming {
  const stretches = [...trail.carried, { plans: trail.plans, closedAt }]
  const first = stretches[0]?.plans[0]
  const opensMidway =
    trail.startsAtFirstRecord !== true && first !== undefined && finishedPhaseCount(first) > 0
  const offsets = offsetsOf(stretches)
  const stints = stretches.flatMap((stretch, order) =>
    stintsOf(stretch, offsets[order] ?? UNKNOWN, order === 0 && opensMidway, keysOf),
  )
  const byKey = groupBy(stints, (stint) => stint.key)
  return (key) => {
    const found = byKey[key] ?? []
    return {
      start: found[0]?.start ?? UNKNOWN,
      duration: totalOf(found.map((stint) => stint.duration)),
      entered: found.length > 0,
    }
  }
}

/** 区間ごとの、待ちを抜いた時間の軸での頭の位置（前の区間の長さの和）。 */
function offsetsOf(stretches: readonly WorkPlanStretch[]): readonly MeasuredTime[] {
  return stretches
    .slice(0, -1)
    .reduce<readonly MeasuredTime[]>(
      (offsets, previous) => [...offsets, sumOf(offsets.at(-1) ?? UNKNOWN, lengthOf(previous))],
      [ZERO],
    )
}

function lengthOf({ plans, closedAt }: WorkPlanStretch): MeasuredTime {
  const origin = plans[0]?.time
  return origin === undefined ? UNKNOWN : spanOf(origin, closedAt)
}

/** 依頼1つぶんの区間の中の、鍵ごとの区間。`unmeasured` なら最初の記録で今だった鍵は測れない。 */
function stintsOf(
  stretch: WorkPlanStretch,
  offset: MeasuredTime,
  unmeasured: boolean,
  keysOf: (record: WorkPlanRecord) => ReadonlySet<string>,
): readonly Stint[] {
  const { plans, closedAt } = stretch
  const origin = plans[0]?.time
  const keys = plans.map(keysOf)
  return keys.flatMap((current, index) =>
    [...current]
      .filter((key) => keys[index - 1]?.has(key) !== true)
      .map((key) => {
        const leftAt = keys.findIndex((later, at) => at > index && !later.has(key))
        const end = leftAt < 0 ? closedAt : (plans[leftAt]?.time ?? closedAt)
        const start = plans[index]?.time ?? closedAt
        const opensUnmeasured = index === 0 && unmeasured
        return {
          key,
          start:
            opensUnmeasured || origin === undefined
              ? UNKNOWN
              : sumOf(offset, spanOf(origin, start)),
          duration: opensUnmeasured ? UNKNOWN : spanOf(start, end),
        }
      }),
  )
}

function currentPhaseKeysOf(record: WorkPlanRecord): ReadonlySet<string> {
  return new Set(
    plannedPhasesOf(record)
      .filter((phase) => phase.state === "current")
      .map((phase) => phase.key),
  )
}

function currentGroupKeysOf(record: WorkPlanRecord): ReadonlySet<string> {
  const entry = record.phases[record.current]
  return new Set(entry === undefined || typeof entry === "string" ? [] : [groupKeyOf(entry)])
}

/** 並列のフェーズの鍵。中のフェーズの名前の並び。フェーズの鍵とは別の集合でだけ使う。 */
function groupKeyOf(group: readonly string[]): string {
  return group.join("\u0000")
}

function spanOf(start: RecordTime, end: RecordTime): MeasuredTime {
  const startAt = recordTimeAt(start)
  const endAt = recordTimeAt(end)
  return startAt === undefined || endAt === undefined
    ? UNKNOWN
    : { kind: "known", milliseconds: endAt - startAt }
}

function parallelLabel(number: PhaseNumber): string {
  const ordinal = phaseOrdinalText(number)
  return ordinal === "" ? "並列" : `並列 ${ordinal}`
}
