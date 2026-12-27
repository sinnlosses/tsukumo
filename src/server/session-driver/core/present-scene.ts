// いまの様子（キャラクターへ依頼に添えて渡す材料）の、いまの値を時計と記録から導く。
// 材料は数と決まった語と札の ID だけで、会話の文面からは何も導かない（依頼の記録から取るのは時刻だけ）。

import { recommendationOrder } from "../../../shared/recommendation/recommendation-order.ts"
import { hasTaskStatus, type TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import type { RestoredEvent } from "../../../shared/session/session-event.ts"
import type { PlanUsage } from "../../../shared/usage/plan-usage.ts"
import { type AwayBand, awayBandOf, type TimeBand, timeBandOf } from "../../core/time-band.ts"
import type { EstimateFit } from "./present-scene-estimate-fit.ts"
import { isResentRequest } from "./resent-request.ts"

/** 使用量の枠の種類。 */
export type PlanUsageWindowName = "five-hour" | "seven-day"

/** いまの様子の値。`?:` の材料は、いまは無い。 */
export type PresentScene = {
  readonly timeBand: TimeBand
  /** 続けて働いた時間（時。1 時間で切り捨てて 2 以上）。 */
  readonly workedHours?: number
  readonly doneToday?: number
  /** 最後の依頼とその前の依頼の間の帯。`requestAt` は最後の依頼の時刻で、同じ空きを見分ける。 */
  readonly away?: { readonly band: AwayBand; readonly requestAt: number }
  /** 8 割を超えた枠（超えた枠が無ければ空）。使用量をまだ知らなければ無い。 */
  readonly overUsage?: readonly PlanUsageWindowName[]
  readonly nextTaskId?: string
  /** 仕分け待ちのドラフトの溜まり。一覧が読めていなければ無い（0 件とは別）。 */
  readonly draftBacklog?: DraftBacklog
  /** 見積もりの当たり具合。下限に満たない群は持たない。 */
  readonly estimateFit: EstimateFit
}

/** 仕分け待ちのドラフトの件数と、最古の経過日数（切り捨て。0 件なら 0）。 */
export type DraftBacklog = { readonly count: number; readonly oldestDays: number }

/** 仕分け待ちのドラフトの溜まりの読み。 */
export type DraftBacklogRead =
  | { readonly kind: "known"; readonly backlog: DraftBacklog }
  | { readonly kind: "unknown" }

/** 今日終えたタスクの数の読み。 */
export type DoneTodayRead =
  | { readonly kind: "known"; readonly count: number }
  | { readonly kind: "unknown" }

/** 次に着手できるタスクの札。 */
export type NextTask = { readonly kind: "known"; readonly id: string } | { readonly kind: "none" }

/** いまの様子を導く材料。時計と IO は呼ぶ側が読んで渡す。 */
export type PresentSceneInput = {
  /** いまの時刻（エポックミリ秒）。 */
  readonly now: number
  /** いまのローカルの時（0〜23）。 */
  readonly hour: number
  /** 依頼の時刻（エポックミリ秒。昇順）。 */
  readonly requestTimes: readonly number[]
  /** 補足メッセージの時刻（エポックミリ秒）。続けて働いた時間の空きの判定にだけ使う。 */
  readonly asideTimes?: readonly number[]
  /** 利用者の入力が無いまま長く空いた区切り。これより前の時刻は、続けて働いた時間に数えない。 */
  readonly workBrokenAt?: number
  readonly doneToday?: number
  readonly planUsage?: PlanUsage
  readonly nextTaskId?: string
  readonly draftBacklog?: DraftBacklog
  readonly estimateFit: EstimateFit
}

const HOUR_MS = 3_600_000

const DAY_MS = 24 * HOUR_MS

/** 週ごとの振り返りが期限で閉じる候補の label。仕分け待ちに数えない。 */
const CANDIDATE_LABEL = "candidate"

/** 隣の利用者の入力との間（またはターンの終わりからの間）がこれ以上あいたら、続けて働いた時間を数え直す。 */
const WORK_BREAK_MS = 30 * 60_000

/** 続けて働いた時間を渡し始める時。 */
const WORKED_HOURS_FLOOR = 2

/** 前の依頼からの経過を渡す空き。 */
const AWAY_MIN_MS = 12 * HOUR_MS

/** 使用量の帯を渡す使用率（百分率）。これを超えた枠を渡す。 */
const PLAN_USAGE_ALERT_UTILIZATION = 80

/** いまの様子の値を導く。 */
export function presentSceneOf(input: PresentSceneInput): PresentScene {
  return {
    timeBand: timeBandOf(input.hour),
    workedHours: workedHoursOf(input),
    doneToday: input.doneToday,
    away: awayOf(input.requestTimes),
    overUsage: input.planUsage === undefined ? undefined : overUsageOf(input.planUsage),
    nextTaskId:
      input.nextTaskId !== undefined && isTaskIdWord(input.nextTaskId)
        ? input.nextTaskId
        : undefined,
    draftBacklog: input.draftBacklog,
    estimateFit: input.estimateFit,
  }
}

/** 組み直した履歴の時刻。 */
export type EarlierTimes = {
  /** 依頼の時刻（昇順）。 */
  readonly requestTimes: readonly number[]
  /** 補足メッセージの時刻（昇順）。 */
  readonly asideTimes: readonly number[]
  /** 最後の出来事の時刻。時刻の分かる出来事が無ければ無い。 */
  readonly lastActiveAt?: number
}

/** 組み直した履歴から、時刻の分かる出来事の時刻だけを取り出す（文面は読まない）。 */
export function restoredTimes(restored: readonly RestoredEvent[]): EarlierTimes {
  const timed = restored
    .flatMap(({ event, time }) => (time.kind === "known" ? [{ event, at: time.at }] : []))
    .toSorted((left, right) => left.at - right.at)
  return {
    requestTimes: timed
      .filter(({ event }) => event.kind === "request" && !isResentRequest(event))
      .map(({ at }) => at),
    asideTimes: timed.filter(({ event }) => event.kind === "aside").map(({ at }) => at),
    lastActiveAt: timed.at(-1)?.at,
  }
}

/** `from` から `to` までが、働きの区切りになる空きか。 */
export function isWorkBreak(from: number, to: number): boolean {
  return to - from >= WORK_BREAK_MS
}

/** タスクの一覧から、おすすめの順の先頭の着手できる札。一覧が読めていない・無ければ `none`。 */
export function nextTaskOf(tasks: TaskSummaryResult): NextTask {
  const head = tasks.kind === "known" ? recommendationOrder(tasks.items)[0] : undefined
  return head === undefined ? { kind: "none" } : { kind: "known", id: head.task.id }
}

/** タスクの一覧から、基準の時刻 `now` のドラフトの溜まり。一覧が読めていなければ `unknown`。 */
export function draftBacklogOf(tasks: TaskSummaryResult, now: number): DraftBacklogRead {
  if (tasks.kind !== "known") {
    return { kind: "unknown" }
  }
  const ages = tasks.items
    .filter((task) => hasTaskStatus(task, "draft") && !task.labels.includes(CANDIDATE_LABEL))
    .map((task) => now - task.createdAtEpochMilliseconds)
  return {
    kind: "known",
    backlog: { count: ages.length, oldestDays: Math.floor(Math.max(0, ...ages) / DAY_MS) },
  }
}

/** 札の ID として渡せる語か（英数字と `-`・`.`・`_` だけ）。 */
export function isTaskIdWord(id: string): boolean {
  return /^[A-Za-z0-9._-]+$/.test(id)
}

function workedHoursOf({
  requestTimes,
  asideTimes = [],
  workBrokenAt = 0,
  now,
}: PresentSceneInput): PresentScene["workedHours"] {
  const times = [...requestTimes, ...asideTimes]
    .filter((at) => at >= workBrokenAt)
    .toSorted((left, right) => left - right)
  // 最後の空きの直後の入力が、続いている働きの先頭。空きが無ければ最初の入力。
  const resumedAt = times.findLastIndex((at, index) => isWorkBreak(times[index - 1] ?? at, at))
  const start = times[Math.max(resumedAt, 0)]
  if (start === undefined) {
    return undefined
  }
  const hours = Math.floor((now - start) / HOUR_MS)
  return hours >= WORKED_HOURS_FLOOR ? hours : undefined
}

function awayOf(requestTimes: readonly number[]): PresentScene["away"] {
  const last = requestTimes.at(-1)
  const before = requestTimes.at(-2)
  if (last === undefined || before === undefined || last - before < AWAY_MIN_MS) {
    return undefined
  }
  return { band: awayBandOf(last - before), requestAt: last }
}

function overUsageOf(usage: PlanUsage): readonly PlanUsageWindowName[] {
  const windows = [
    ["five-hour", usage.fiveHour.utilization],
    ["seven-day", usage.sevenDay.utilization],
  ] as const
  return windows
    .filter(([, utilization]) => (utilization ?? 0) > PLAN_USAGE_ALERT_UTILIZATION)
    .map(([name]) => name)
}
