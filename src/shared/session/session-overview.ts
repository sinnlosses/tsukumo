// セッションの概況（`SessionOverview`）と、セッションの状態からそれを組む純粋な導出、全セッションぶんを流すときの変化の形。
// 選んでいないセッションの行に出すぶんだけを持ち、レポートの本文・ツールの入出力・依頼の文面は写さない。
// 時間は起点の時刻で持ち、`now` で毎秒変わる値は載せない（前の概況と比べて、変わったときだけ流せる）。

import { isPlainObject } from "remeda"
import { z } from "zod"

import { effectiveAccent } from "../character-pack/character.ts"
import type { StampedPendingAsk } from "../session-driver/pending-ask.ts"
import type { StampedPermissionDenial } from "../session-driver/permission-denial.ts"
import { summarizeToolInput } from "../session-driver/tool-summary.ts"
import type { TurnFailure } from "../session-driver/turn-failure.ts"
import {
  hasInquiry,
  isExchangeClosed,
  newestTurnResultOf,
  type RoomStatus,
  roomStatusOf,
  type TurnResult,
} from "./conversation-moment.ts"
import { type SeatedLane, seatedLanesOf } from "./lane-seat.ts"
import { type SessionRestoration, sessionRestorationSchema } from "./session-restoration.ts"
import { isSessionSlot, type SessionSlot, sessionSlotSchema } from "./session-slot.ts"
import type { SessionState } from "./session-state.ts"
import { latestSpeechOf } from "./turn-speech.ts"
import { currentWorkPlan } from "./work-plan-fold.ts"
import { currentPhaseOf } from "./work-plan.ts"
import { type WorkSegmentState, workSegmentsOf, type WorkStripPosition } from "./work-segment.ts"
import { type WorkStripElapsed, workStripOverviewOf } from "./work-strip-overview.ts"

export type SessionOverview = {
  readonly slot: SessionSlot
  readonly status: RoomStatus
  readonly progress: SessionOverviewProgress
  readonly latestSpeech?: string
  /** 最新のやり取りが失敗で終わったときの理由。 */
  readonly failure?: TurnFailure
  readonly inquiries: readonly SessionOverviewInquiry[]
  /** このセッションの会話の中で決着していないレーン。席の順。 */
  readonly lanes: readonly SeatedLane[]
  readonly character?: {
    readonly name: string
    readonly face?: string
    readonly accent?: string
  }
  readonly cwd: string
  readonly claude: "running" | "dormant" | "ended"
}

/**
 * ワークプランの進み。雑談中と、進み具合のプログレスバーを出さない場面は `none`。
 * プログレスバーと違い、答え待ち・失敗・停止でも、止まったフェーズの名前と位置を持つ。
 */
export type SessionOverviewProgress =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      /** 今のフェーズの名前。ワークプランが無いときと完了したときは空。 */
      readonly heading: string
      readonly position: WorkStripPosition
      readonly segments: readonly WorkSegmentState[]
      readonly elapsed: WorkStripElapsed
    }

/** 答える相手1件。`id` は `session.answer` に渡す答え待ちの `id`、`askedAt` は届いた時刻（エポックミリ秒）。 */
export type SessionOverviewInquiry =
  | {
      readonly kind: "permission"
      readonly id: string
      readonly askedAt: number
      readonly toolName: string
      /** 呼び出しの対象の1行（`summarizeToolInput`）。 */
      readonly target: string
    }
  | {
      readonly kind: "question"
      readonly id: string
      readonly askedAt: number
      readonly questions: readonly {
        readonly text: string
        readonly multiSelect: boolean
        readonly optionLabels: readonly string[]
        /** 選ぶとあとで戻せない選択肢を含むか（添え書きが無ければ false）。 */
        readonly hasIrreversibleOption: boolean
      }[]
    }
  | {
      readonly kind: "denial"
      readonly id: string
      readonly askedAt: number
      readonly toolName: string
      readonly reason: string
    }

/**
 * 全セッションの概況の変化1つ。
 * `all` は全件と、保存から戻す途中か戻せなかった件を行の並びの順に持ち、購読の最初と、件が加わったときと、戻す件が変わったときに流れる。
 * `changed` は前に流した件の差し替え、`removed` はレジストリから外れた番号。
 * `selected` は端末から選ばれた番号で、開いているタブが描く件を替える（概況は変わらない）。
 */
export type SessionOverviewChange =
  | {
      readonly kind: "all"
      readonly overviews: readonly SessionOverview[]
      readonly restorations: readonly SessionRestoration[]
    }
  | { readonly kind: "changed"; readonly overview: SessionOverview }
  | { readonly kind: "removed"; readonly slot: SessionSlot }
  | { readonly kind: "selected"; readonly slot: SessionSlot }

const sessionOverviewSchema = z.custom<SessionOverview>(
  (value) => isPlainObject(value) && isSessionSlot(value["slot"]),
)

const sessionOverviewChangeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("all"),
    overviews: z.array(sessionOverviewSchema),
    restorations: z.array(sessionRestorationSchema),
  }),
  z.object({ kind: z.literal("changed"), overview: sessionOverviewSchema }),
  z.object({ kind: z.literal("removed"), slot: sessionSlotSchema }),
  z.object({ kind: z.literal("selected"), slot: sessionSlotSchema }),
])

/**
 * 届いた値を概況の変化として受け取る。封筒が読めないときは undefined。
 * `parseServerFrame` と同じく、確かめるのは種類と番号までで、概況の中身は見ない。
 */
export function parseSessionOverviewChange(value: unknown): SessionOverviewChange | undefined {
  const parsed = sessionOverviewChangeSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

/** 変化1つを、並びを保ったまま手元の全件へ当てる。 */
export function foldSessionOverviews(
  overviews: readonly SessionOverview[],
  change: SessionOverviewChange,
): readonly SessionOverview[] {
  switch (change.kind) {
    case "all":
      return change.overviews
    case "changed":
      return overviews.map((overview) =>
        overview.slot === change.overview.slot ? change.overview : overview,
      )
    case "removed":
      return overviews.filter((overview) => overview.slot !== change.slot)
    case "selected":
      return overviews
  }
}

export type SessionOverviewSource = {
  readonly slot: SessionSlot
  readonly cwd: string
  readonly state: SessionState
}

export function sessionOverviewOf(
  { slot, cwd, state }: SessionOverviewSource,
  now: number,
): SessionOverview {
  const newestResult = newestTurnResultOf(state)
  return {
    slot,
    status: roomStatusOf({ pendingActive: hasInquiry(state), newestResult }),
    progress: progressOf(state, newestResult, now),
    latestSpeech: latestSpeechOf(state),
    failure:
      newestResult === "failed"
        ? state.records.findLast((record) => record.kind === "turn-failure")?.failure
        : undefined,
    inquiries: [
      ...state.pending.map((ask) => inquiryOfPending(ask, cwd)),
      ...state.permissionDenials.map(inquiryOfDenial),
    ],
    lanes: seatedLanesOf(state),
    character:
      state.character === undefined
        ? undefined
        : {
            name: state.character.name,
            face: state.character.face,
            accent: effectiveAccent(state.character, state.chatMode),
          },
    cwd,
    claude: sessionClaudeOf(state),
  }
}

export function sessionClaudeOf(state: SessionState): SessionOverview["claude"] {
  if (state.endedReason !== undefined) {
    return "ended"
  }
  return state.driverDormant ? "dormant" : "running"
}

function progressOf(
  state: SessionState,
  newestResult: TurnResult,
  now: number,
): SessionOverviewProgress {
  const strip = workStripOverviewOf(
    { ...state, newestResult },
    { working: !isExchangeClosed(state), narrow: false },
    now,
  )
  if (state.chatMode || strip.kind === "hidden") {
    return { kind: "none" }
  }
  const plan = currentWorkPlan(state.records)
  const phase = currentPhaseOf(plan)
  const finished = newestResult === "done"
  const { segments, position } = workSegmentsOf(plan, {
    asking: state.pending[0] !== undefined,
    finished,
  })
  return {
    kind: "shown",
    heading: phase.kind === "phase" && !finished ? phase.name : "",
    position,
    segments: segments.map((segment) => segment.state),
    elapsed: strip.elapsed,
  }
}

function inquiryOfPending(ask: StampedPendingAsk, cwd: string): SessionOverviewInquiry {
  const { id, askedAt } = ask
  switch (ask.kind) {
    case "permission":
      return {
        kind: "permission",
        id,
        askedAt,
        toolName: ask.toolName,
        target: summarizeToolInput(ask.toolName, ask.input, "keep", cwd),
      }
    case "question":
      return {
        kind: "question",
        id,
        askedAt,
        questions: ask.questions.map((question) => ({
          text: question.text,
          multiSelect: question.multiSelect,
          optionLabels: question.options.map((option) => option.label),
          hasIrreversibleOption: ask.briefs.some(
            (brief) =>
              brief.header === question.header &&
              brief.options.some((option) => option.irreversible),
          ),
        })),
      }
  }
}

function inquiryOfDenial(denial: StampedPermissionDenial): SessionOverviewInquiry {
  return {
    kind: "denial",
    id: denial.toolUseId,
    askedAt: denial.deniedAt,
    toolName: denial.toolName,
    reason: denial.reason,
  }
}
