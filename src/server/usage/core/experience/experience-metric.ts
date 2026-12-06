// 進行の計測値を記録するときの判断（局面の移り変わりから何を1行にするか）と、書き口・読み口の契約。
//
// 見るのはイベントの種類と、畳んだあとの姿から導く局面（`conversationMoment`）だけ。
// 依頼の文面もセリフもツールの引数も、`ExperienceMetricEntry` に口が無いので通らない。

import { LEAF_COMPONENT_KINDS } from "../../../../shared/report/a2ui-report-catalog.ts"
import { reportOutline, sectionLeaves } from "../../../../shared/report/report-outline.ts"
import { staticReportComponents } from "../../../../shared/report/report-static-component-list.ts"
import {
  type ConversationMoment,
  conversationMoment,
} from "../../../../shared/session/conversation-moment.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import { phaseCount, type WorkEstimate } from "../../../../shared/session/work-plan.ts"
import type {
  ClosedMoment,
  SplitDivider,
} from "../../../../shared/usage/experience-metric-record.ts"
import { reportBodyChars } from "./report-body-length.ts"

/** 進行の計測値の読み書きの関数。書けなくても・読めなくても例外を投げない。 */
export type ExperienceMetricLog = {
  readonly append: (entry: ExperienceMetricEntry) => void
  /** 期間に入る行を古い→新しい順に返す。壊れた行・版が違う行は読まずに落とす。 */
  readonly readRange: (period: ExperienceMetricPeriod) => readonly ExperienceMetricEntry[]
}

/** 集計の対象にする期間。両端を含むローカル日付（`YYYY-MM-DD`）。 */
export type ExperienceMetricPeriod = {
  readonly startDate: string
  readonly endDate: string
}

/**
 * 記録の1件（書き出す行そのものではない）。
 * `at` はエポックミリ秒で、ISO 8601 への変換と日付ごとのファイルの選択は `adapter` 側の仕事。
 */
export type ExperienceMetricEntry = ConclusionEntry | RecoveryEntry | SplitEntry | ReadingEntry

/** 最終レポートで閉じてから、次の依頼を送るまで。`at` は次の依頼の時刻。 */
export type ReadingEntry = {
  readonly at: number
  readonly sessionId: string
  readonly kind: "reading"
  readonly readingSeconds: number
  readonly bodyChars: number
  readonly tableRate: number
  readonly hasDiagram: boolean
}

/** 依頼1つを送ってから、そのやり取りが閉じるまで。 */
export type ConclusionEntry = {
  readonly at: number
  readonly sessionId: string
  readonly kind: "conclusion"
  readonly moment: ClosedMoment
  readonly untilConclusionMs: number
  readonly askingMs: number
  readonly askCount: number
  /** 依頼の中で最初に受け取った見積もり。`work_plan` を呼ばない依頼と、見積もりを省いた依頼は持たない。 */
  readonly estimate?: WorkEstimate
  /** 依頼の中のワークプランが委譲先のフェーズの範囲を持ったか。 */
  readonly delegated: boolean
  /** 最後に受け取ったワークプランの段の数。ワークプランが無ければ 0。 */
  readonly phaseCount: number
  /** `report` のフェーズの閉じ方が `stopped` だったか。 */
  readonly planStopped: boolean
}

/** つまずいてから、次に依頼が `deliver` で閉じるまで。 */
export type RecoveryEntry = {
  readonly at: number
  readonly sessionId: string
  readonly kind: "recovery"
  readonly hands: number
  readonly untilRecoveryMs: number
}

/** 仕切りを離した1回。 */
export type SplitEntry = {
  readonly at: number
  readonly sessionId: string
  readonly kind: "split"
  readonly divider: SplitDivider
  readonly releasedPercent: number
  readonly previousPercent: number
}

/** 仕切りを離したときの入力（時刻とセッションIDは含まない）。 */
export type SplitRelease = {
  readonly divider: SplitDivider
  readonly releasedPercent: number
  readonly previousPercent: number
}

/** 仕切りを離した1回を、記録の1件に組む。 */
export function splitEntry(release: SplitRelease, sessionId: string, at: number): SplitEntry {
  return {
    at,
    sessionId,
    kind: "split",
    divider: release.divider,
    releasedPercent: release.releasedPercent,
    previousPercent: release.previousPercent,
  }
}

/**
 * 局面の移り変わりを見て、閉じた依頼とつまずきからの立ち直りを記録へ1行ずつ渡す係。
 * 起こし直しをまたいで持つ（立ち直りまでの手数は、起こし直しをまたいで数えるため）。
 */
export type ExperienceMetricRecorder = {
  /** 駆動由来のイベント1件を畳んだあとに呼ぶ。`state` は畳んだあとの姿。復元の再生は渡さない。 */
  readonly observe: (event: SessionEvent, state: SessionState, at: number) => void
  /** 起こし直したときに呼ぶ。開いている依頼は行を書かずに捨て、立ち直り待ちなら1手と数える。 */
  readonly noteRestart: () => void
}

/** {@link ExperienceMetricRecorder} を1つ起こす。 */
export function createExperienceMetricRecorder(log: ExperienceMetricLog): ExperienceMetricRecorder {
  let tally: ExperienceTally = INITIAL_EXPERIENCE_TALLY
  let reading: PendingReading = { kind: "none" }

  return {
    observe: (event, state, at) => {
      const step = stepExperience(tally, event, state, at)
      tally = step.tally
      const readStep = stepReading(reading, event, state, at, step.entries)
      reading = readStep.reading
      for (const entry of [...readStep.entries, ...step.entries]) {
        log.append(entry)
      }
    },
    noteRestart: () => {
      reading = { kind: "none" }
      tally = {
        last: { kind: "unsynced" },
        exchange: { kind: "none" },
        recovery: countHand(tally.recovery),
      }
    },
  }
}

/**
 * 係が持ち回る勘定。
 *
 * - `last`: 前のイベントのあとの局面。起こした直後・起こし直した直後・雑談のあいだは、復元の再生で姿が飛ぶので `unsynced` にし、次のイベントでは移り変わりを数えずに合わせるだけにする
 * - `exchange`: いちばん新しい依頼が閉じるまでの勘定
 * - `recovery`: つまずいてから、次に依頼が `deliver` で閉じるまでの勘定
 */
type ExperienceTally = {
  readonly last:
    | { readonly kind: "unsynced" }
    | { readonly kind: "seen"; readonly moment: ConversationMoment }
  readonly exchange: { readonly kind: "none" } | OpenExchange
  readonly recovery: Recovery
}

type OpenExchange = {
  readonly kind: "open"
  readonly requestedAt: number
  readonly asking: { readonly kind: "idle" } | { readonly kind: "asking"; readonly since: number }
  readonly askingMs: number
  readonly askCount: number
  readonly plan: PlanTally
}

/** 開いている依頼のワークプランの勘定。見積もりは最初に受け取ったものから動かさない。 */
type PlanTally = {
  readonly estimate?: WorkEstimate
  readonly delegated: boolean
  readonly phaseCount: number
  readonly planStopped: boolean
}

const NO_PLAN_TALLY = {
  delegated: false,
  phaseCount: 0,
  planStopped: false,
} as const satisfies PlanTally

type Recovery =
  | { readonly kind: "none" }
  | { readonly kind: "recovering"; readonly failedAt: number; readonly hands: number }

type ExperienceStep = {
  readonly tally: ExperienceTally
  readonly entries: readonly ExperienceMetricEntry[]
}

const INITIAL_EXPERIENCE_TALLY = {
  last: { kind: "unsynced" },
  exchange: { kind: "none" },
  recovery: { kind: "none" },
} satisfies ExperienceTally

/** イベント1件ぶん勘定を進め、書く行を返す。 */
function stepExperience(
  tally: ExperienceTally,
  event: SessionEvent,
  state: SessionState,
  at: number,
): ExperienceStep {
  if (state.chatMode) {
    return { tally: INITIAL_EXPERIENCE_TALLY, entries: [] }
  }
  const requested: ExperienceTally =
    event.kind === "request"
      ? {
          ...tally,
          exchange: {
            kind: "open",
            requestedAt: at,
            asking: { kind: "idle" },
            askingMs: 0,
            askCount: 0,
            plan: NO_PLAN_TALLY,
          },
          recovery: countHand(tally.recovery),
        }
      : tally
  const moment = conversationMoment(state)
  const seen: ExperienceTally = { ...requested, last: { kind: "seen", moment } }
  if (requested.last.kind === "unsynced") {
    return { tally: seen, entries: [] }
  }
  const exchange = followPlan(followAsking(seen.exchange, moment, at), event)
  if (exchange.kind === "open" && (moment === "deliver" || moment === "stumble")) {
    return closeExchange(seen, exchange, moment, state, at)
  }
  const failedWhileIdle = moment === "stumble" && requested.last.moment !== "stumble"
  return {
    tally: {
      ...seen,
      exchange,
      recovery: failedWhileIdle ? startRecovery(seen.recovery, at) : seen.recovery,
    },
    entries: [],
  }
}

/**
 * 最終レポートで閉じてから、次の依頼を待っている勘定。
 * サーバは描画の完了を知らないので、閉じた時刻（`deliver` の行を書く時刻）を読み始めとする。
 */
type PendingReading =
  | { readonly kind: "none" }
  | {
      readonly kind: "pending"
      readonly closedAt: number
      readonly sessionId: string
      readonly shape: ReadingShape
    }

type ReadingShape = {
  readonly bodyChars: number
  readonly tableRate: number
  readonly hasDiagram: boolean
}

const DIAGRAM_BLOCK_KINDS: ReadonlySet<string> = new Set([
  "mermaid",
  "graph",
  "chart",
  "chartGrid",
  "svg",
  "timeline",
  "image",
  "shots",
  "samples",
  "taskGraph",
])

/** 次の依頼で読む時間の行を書き、`deliver` で閉じたら次の勘定を始める（`stumble` で閉じたら捨てる）。雑談のあいだは持たない。 */
function stepReading(
  reading: PendingReading,
  event: SessionEvent,
  state: SessionState,
  at: number,
  closed: readonly ExperienceMetricEntry[],
): { readonly reading: PendingReading; readonly entries: readonly ReadingEntry[] } {
  if (state.chatMode) {
    return { reading: { kind: "none" }, entries: [] }
  }
  const entries: readonly ReadingEntry[] =
    event.kind === "request" && reading.kind === "pending"
      ? [
          {
            at,
            sessionId: reading.sessionId,
            kind: "reading",
            readingSeconds: (at - reading.closedAt) / 1000,
            ...reading.shape,
          },
        ]
      : []
  const afterRequest: PendingReading = event.kind === "request" ? { kind: "none" } : reading
  const conclusion = closed.find((entry) => entry.kind === "conclusion")
  if (conclusion === undefined) {
    return { reading: afterRequest, entries }
  }
  return {
    reading:
      conclusion.moment === "deliver"
        ? {
            kind: "pending",
            closedAt: at,
            sessionId: conclusion.sessionId,
            shape: readingShapeOf(state),
          }
        : { kind: "none" },
    entries,
  }
}

/** いちばん新しい `report` の記録から、字数・表の割合・図の有無だけを取る。本文は持ち出さない。 */
function readingShapeOf(state: SessionState): ReadingShape {
  const report = state.records.findLast((record) => record.kind === "report")
  if (report === undefined) {
    return { bodyChars: 0, tableRate: 0, hasDiagram: false }
  }
  const outline = reportOutline(staticReportComponents(report.components).components)
  const leaves = sectionLeaves(outline)
  return {
    bodyChars: reportBodyChars(report),
    tableRate:
      leaves.length === 0
        ? 0
        : leaves.filter((leaf) => leaf.component === "Table").length / leaves.length,
    hasDiagram:
      outline.figure.length > 0 ||
      leaves.some(
        (leaf) =>
          DIAGRAM_BLOCK_KINDS.has(LEAF_COMPONENT_KINDS[leaf.component]) ||
          (leaf.component === "Compare" && leaf.relation === "before-after"),
      ),
  }
}

/** 立ち直り待ちのあいだなら、1手を足す。 */
function countHand(recovery: Recovery): Recovery {
  return recovery.kind === "recovering" ? { ...recovery, hands: recovery.hands + 1 } : recovery
}

/** つまずいた。すでに立ち直り待ちなら、最初につまずいた時刻のまま続ける。 */
function startRecovery(recovery: Recovery, at: number): Recovery {
  return recovery.kind === "recovering" ? recovery : { kind: "recovering", failedAt: at, hands: 0 }
}

/** 答え待ちに入った・出たを、開いている依頼の勘定に積む。重なったお伺いは1回と数える。 */
function followAsking(
  exchange: ExperienceTally["exchange"],
  moment: ConversationMoment,
  at: number,
): ExperienceTally["exchange"] {
  if (exchange.kind === "none") {
    return exchange
  }
  if (exchange.asking.kind === "idle" && moment === "ask") {
    return { ...exchange, asking: { kind: "asking", since: at }, askCount: exchange.askCount + 1 }
  }
  if (exchange.asking.kind === "asking" && moment !== "ask") {
    return {
      ...exchange,
      asking: { kind: "idle" },
      askingMs: exchange.askingMs + (at - exchange.asking.since),
    }
  }
  return exchange
}

/** `work_plan` の呼び出しと `report` のフェーズの閉じ方を、開いている依頼の勘定に積む。 */
function followPlan(
  exchange: ExperienceTally["exchange"],
  event: SessionEvent,
): ExperienceTally["exchange"] {
  if (exchange.kind === "none") {
    return exchange
  }
  const { plan } = exchange
  if (event.kind === "work-plan") {
    const estimate = plan.estimate ?? event.estimate
    return {
      ...exchange,
      plan: {
        ...(estimate === undefined ? {} : { estimate }),
        delegated: plan.delegated || event.delegatedRange.kind !== "none",
        phaseCount: phaseCount(event.phases),
        planStopped: plan.planStopped,
      },
    }
  }
  if (event.kind === "report" && event.workPlanClosing === "stopped") {
    return { ...exchange, plan: { ...plan, planStopped: true } }
  }
  return exchange
}

/**
 * 開いていた依頼が閉じた。閉じた依頼を1行、`deliver` で閉じて立ち直り待ちだったら立ち直りも1行書く。
 * セッションIDが分からないうちは、勘定だけ進めて行は書かない。
 */
function closeExchange(
  tally: ExperienceTally,
  exchange: OpenExchange,
  moment: ClosedMoment,
  state: SessionState,
  at: number,
): ExperienceStep {
  const recovery = tally.recovery
  const recovered = moment === "deliver" && recovery.kind === "recovering"
  const nextTally: ExperienceTally = {
    ...tally,
    exchange: { kind: "none" },
    recovery: recovered
      ? { kind: "none" }
      : moment === "stumble"
        ? startRecovery(recovery, at)
        : recovery,
  }
  if (state.session.kind === "starting") {
    return { tally: nextTally, entries: [] }
  }
  const sessionId = state.session.sessionId
  const conclusion: ConclusionEntry = {
    at,
    sessionId,
    kind: "conclusion",
    moment,
    untilConclusionMs: at - exchange.requestedAt,
    askingMs: exchange.askingMs,
    askCount: exchange.askCount,
    ...exchange.plan,
  }
  const recoveries: readonly RecoveryEntry[] =
    recovered && recovery.kind === "recovering"
      ? [
          {
            at,
            sessionId,
            kind: "recovery",
            hands: recovery.hands,
            untilRecoveryMs: at - recovery.failedAt,
          },
        ]
      : []
  return { tally: nextTally, entries: [conclusion, ...recoveries] }
}
