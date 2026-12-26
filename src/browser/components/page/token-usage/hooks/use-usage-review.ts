// トークン消費の画面の「減らし方を見てもらう」区画（ふだん・見直し中・結果）のロジック。
//
// 見直しと提案の実行は会話とは別の問い合わせで走り、見直し中かどうか・フェーズの進み・セリフ・結果・前回の提案・提案の実行の様子は
// サーバの状態（`SessionState.usageReview` / `previousUsageReview` / `usageProposalRun`）が持つ。
// ここが畳むのは:
// - 経過時間の刻み（ローカルなタイマー）
// - フェーズの右に添える数（モデルの数・キャッシュ読み・ツールの種類）。
//   スキルからは受け取らず、既存の集計（手続き `tokenUsage.summary` に見直しの期間を渡す）から引く。
//   手続きの入力は選べる日数（1/7/30）だけなので、見直しの期間がそれ以外なら数を出さない
// - ボタンを押せない理由（提案の実行が走っている間だけ）。
//   結果の場面の主ボタン・「もう一度見てもらう」にも同じ理由を使う
// - 「前回の提案」を開いた・閉じたの1つの真偽値（`viewingPrevious`）。
//   `usageReview` はプロセスを起こし直すとふだんへ戻るので、「前回の結果を見ている」はサーバの状態に持たず、この区画だけのローカルな見た目にする

import { skipToken, useQuery } from "@tanstack/react-query"
import { useState } from "react"

import {
  TOKEN_USAGE_DAYS_CHOICES,
  type TokenUsageDays,
  type TokenUsageSummary,
} from "../../../../../shared/usage/token-usage-summary.ts"
import {
  USAGE_PROPOSAL_KIND_METRICS,
  usageProposalKey,
  type UsageProposal,
  type UsageProposalCategory,
  type UsageProposalEstimate,
  type UsageProposalEvidence,
  type UsageProposalImpact,
  type UsageProposalFollowUp,
  type UsageProposalMetric,
  type UsageProposalSource,
} from "../../../../../shared/usage/usage-proposal.ts"
import {
  USAGE_REVIEW_STAGE_LABELS,
  USAGE_REVIEW_STAGES,
  type PreviousUsageReview,
  type UsageProposalEffect,
  type UsageProposalRun,
  type UsageProposalRunOutcome,
  type UsageReviewBurst,
  type UsageReviewFindings,
  type UsageReviewProgress,
  type UsageReviewSpeech,
  type UsageReviewStage,
} from "../../../../../shared/usage/usage-review.ts"
import { formatElapsed } from "../../../../../shared/utils/elapsed-time.ts"
import { characterFaceInfo, type CharacterFaceInfo } from "../../../../domain/character-face.ts"
import { useNowWhile } from "../../../../stores/clock.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession, type SessionDispatch } from "../../../../stores/session.ts"
import { clockTime, localTimeZoneId, zonedDateTime } from "../../../../utils/clock.ts"
import { formatCount } from "../../../../utils/format-count.ts"
import { totalUsage } from "../domain/usage-format.ts"

const PROPOSAL_RUNNING_BLOCKED_REASON = "いま提案を頼んでいる。終わってからもう一度押す。"

/** ボタンを押せるか（押せないときは理由を添える）。 */
type UsageReviewStartAvailability =
  | { readonly kind: "available" }
  | { readonly kind: "blocked"; readonly reason: string }

type ReviewPeriod =
  | { readonly kind: "none" }
  | { readonly kind: "days"; readonly days: TokenUsageDays }

type ReviewStageSummary =
  | { readonly kind: "none" }
  | { readonly kind: "known"; readonly summary: TokenUsageSummary }

/** フェーズの右に添える数。数える元が無いフェーズ（コンテキスト・見直し案）は常に `none`。 */
type UsageReviewStageCount =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly label: string }

export type UsageReviewStageStatus = "done" | "running" | "pending"

/** フェーズ1つぶんの見た目。 */
export type UsageReviewStageView = {
  readonly stage: UsageReviewStage
  readonly label: string
  readonly status: UsageReviewStageStatus
  readonly count: UsageReviewStageCount
}

/** 走っている見直しか提案の実行の直近のセリフ。まだ無ければ `none`。 */
type UsageReviewSpeechView = UsageReviewSpeech

/**
 * 札1枚ぶんの提案の実行の様子。実行した提案（`usageProposalRun.key`）の札にだけ出す。
 *
 * - `none`: この提案はまだ頼んでいない（ほかの提案を頼んだ・一度も頼んでいない）
 * - `running`: 頼んでいる。経過・セリフ・止める口を添える
 * - `ended`: 終わった。次に頼むまで終わり方とセリフを出し続ける
 */
export type UsageProposalRunView =
  | { readonly kind: "none" }
  | {
      readonly kind: "running"
      readonly elapsedText: string
      readonly speech: UsageReviewSpeechView
      readonly onInterrupt: () => void
    }
  | {
      readonly kind: "ended"
      readonly outcome: UsageProposalRunOutcome
      readonly speech: UsageReviewSpeechView
    }

/** 「前回の提案」のリンク。無ければ出さない。 */
type PreviousUsageReviewView =
  | { readonly kind: "none" }
  | { readonly kind: "found"; readonly dateLabel: string; readonly onOpen: () => void }

/**
 * 結果の場面を閉じて「前回の提案」を開く前の画面へ戻る口。
 * 実際の結果（`usageReview.kind === "result"`）には、戻る先の「ふだん」が無いので出さない。
 */
type UsageReviewResultClose =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly onClose: () => void }

/** 結果のカード1枚ぶんの見た目。 */
export type UsageReviewResultProposalView = {
  /** `usageProposalKey`。React の `key` と `usageReview.dismissProposal` の的の両方に使う。 */
  readonly key: string
  readonly category: UsageProposalCategory
  readonly impact: UsageProposalImpact
  readonly title: string
  /** 変えるもの。無ければ空の文字列。 */
  readonly change: string
  readonly estimate: UsageProposalEstimate
  readonly loss: string
  readonly evidence: UsageProposalEvidence
  readonly source: UsageProposalSource
  /** 検証指標のこの期間での値。測れなければ無い。 */
  readonly metricValue?: number
  /** 検証指標の名前と単位（種類で決まる）。 */
  readonly metric: UsageProposalMetric
  readonly basis: string
  readonly action: string
  /** 主ボタンの種類（`delegate` / `task` / `self`）。文言は見た目の側が持つ。 */
  readonly followUp: UsageProposalFollowUp
  /** 主ボタンを押すと `usageReview.runProposal` を1回送る。 */
  readonly onPrimary: () => void
  /** 「見送る」を押すと `usageReview.dismissProposal` を1回送る。 */
  readonly onDismiss: () => void
  readonly run: UsageProposalRunView
}

export type UseUsageReviewResult = {
  /** キャラクターの顔（`<CharacterFace>`。ふだん・見直し中・結果のどれにも出す）。 */
  readonly face: CharacterFaceInfo
  readonly characterName?: string
} & (
  | {
      readonly kind: "idle"
      readonly start: UsageReviewStartAvailability
      readonly onStart: () => void
      readonly previousReview: PreviousUsageReviewView
    }
  | {
      readonly kind: "running"
      readonly elapsedText: string
      readonly speech: UsageReviewSpeechView
      readonly onInterrupt: () => void
      readonly stages: readonly UsageReviewStageView[]
    }
  | {
      readonly kind: "result"
      /** 「[MM-DD HH:MM]」の形（この端末のローカルの日時）。 */
      readonly reviewedAtLabel: string
      /** 「直近 N 日」（1日だけは「今日」）。 */
      readonly periodLabel: string
      readonly headline: string
      /** 空なら「いま出せる提案は無い」の一言を出す（見送りきった・スキルが挙げなかったの両方）。 */
      readonly proposals: readonly UsageReviewResultProposalView[]
      /** 採用した提案の前後。届いた値のまま持ち、割合や差は計算し直さない。届いていなければ空。 */
      readonly effects: readonly UsageProposalEffect[]
      /** 提案の割合の分母から外した単発の大口。届いていなければ空。 */
      readonly bursts: readonly UsageReviewBurst[]
      /**
       * 「もう一度見てもらう」を押せるか。押せないときは各提案の主ボタンも押せない。
       * 押せない理由を主ボタンの数だけ繰り返さずここに1つだけ出す。
       */
      readonly retry: UsageReviewStartAvailability
      readonly onRetry: () => void
      /** 「前回の提案」から開いたときだけ「閉じる」を出す。 */
      readonly close: UsageReviewResultClose
    }
)

export function useUsageReview(): UseUsageReviewResult {
  const dispatch = useSession((session) => session.dispatch)
  const usageReview = useSession((session) => session.state.usageReview)
  const previousUsageReview = useSession((session) => session.state.previousUsageReview)
  const usageProposalRun = useSession((session) => session.state.usageProposalRun)
  const character = useSession((session) => session.state.character)
  const [viewingPrevious, setViewingPrevious] = useState(false)

  const reviewDays =
    usageReview.kind === "running" && usageReview.progress.kind === "stage"
      ? asTokenUsageDays(usageReview.progress.days)
      : undefined
  const summary = useReviewStageSummary(
    reviewDays === undefined ? { kind: "none" } : { kind: "days", days: reviewDays },
  )

  const ticking = usageReview.kind === "running" || usageProposalRun.kind === "running"
  const now = useNowWhile(ticking)

  const face = characterFaceInfo(character)
  const characterName = character?.name
  const start = () => {
    setViewingPrevious(false)
    void dispatch.usageReview.start()
  }
  const interrupt = () => {
    void dispatch.usageReview.interrupt()
  }
  const elapsedText = (startedAt: number): string =>
    formatElapsed(Math.max(0, Math.floor((now - startedAt) / 1000)))
  const proposalActions: ProposalActions = {
    dispatch,
    run: usageProposalRun,
    elapsedText,
    interrupt,
  }
  const availability = startAvailability(usageProposalRun)

  if (usageReview.kind === "running") {
    return {
      kind: "running",
      face,
      characterName,
      elapsedText: elapsedText(usageReview.startedAt),
      speech: usageReview.speech,
      onInterrupt: interrupt,
      stages: stageViews(usageReview.progress, summary),
    }
  }

  if (usageReview.kind === "result") {
    return {
      kind: "result",
      face,
      characterName,
      ...resultView(usageReview.reviewedAt, usageReview.findings, proposalActions),
      retry: availability,
      onRetry: start,
      close: { kind: "none" },
    }
  }

  if (viewingPrevious && previousUsageReview.kind === "found") {
    return {
      kind: "result",
      face,
      characterName,
      ...resultView(previousUsageReview.reviewedAt, previousUsageReview.findings, proposalActions),
      retry: availability,
      onRetry: start,
      close: { kind: "shown", onClose: () => setViewingPrevious(false) },
    }
  }

  return {
    kind: "idle",
    face,
    characterName,
    start: availability,
    onStart: start,
    previousReview: previousReviewView(previousUsageReview, () => setViewingPrevious(true)),
  }
}

type ProposalActions = {
  readonly dispatch: SessionDispatch
  readonly run: UsageProposalRun
  readonly elapsedText: (startedAt: number) => string
  readonly interrupt: () => void
}

/** 見直しも提案の実行も1度に1つだけ走るので、提案の実行が走っている間は始められない。 */
function startAvailability(run: UsageProposalRun): UsageReviewStartAvailability {
  return run.kind === "running"
    ? { kind: "blocked", reason: PROPOSAL_RUNNING_BLOCKED_REASON }
    : { kind: "available" }
}

function previousReviewView(
  previous: PreviousUsageReview,
  onOpen: () => void,
): PreviousUsageReviewView {
  if (previous.kind === "none") {
    return { kind: "none" }
  }
  return { kind: "found", dateLabel: monthDayLabel(previous.reviewedAt), onOpen }
}

/**
 * 結果の場面の中身（頭の日時・期間・一言・提案の並び）。
 * 今回の結果（`usageReview.kind === "result"`）と「前回の提案」を開いたとき（`previousUsageReview`）の両方を同じ札の形で出すので、組み立てをここ1つに揃える。
 */
function resultView(
  reviewedAt: number,
  findings: UsageReviewFindings,
  actions: ProposalActions,
): Pick<
  Extract<UseUsageReviewResult, { readonly kind: "result" }>,
  "reviewedAtLabel" | "periodLabel" | "headline" | "proposals" | "effects" | "bursts"
> {
  return {
    reviewedAtLabel: reviewedAtLabel(reviewedAt),
    periodLabel: periodLabel(findings.days),
    headline: findings.headline,
    effects: findings.effects,
    bursts: findings.bursts,
    proposals: findings.proposals.map((proposal) => {
      const key = usageProposalKey(proposal)
      const target = proposalTarget(proposal)
      return {
        key,
        category: proposal.category,
        impact: proposal.impact,
        title: proposal.title,
        change: proposal.change,
        estimate: proposal.estimate,
        loss: proposal.loss,
        evidence: proposal.evidence,
        source: proposal.source,
        ...(proposal.metricValue === undefined ? {} : { metricValue: proposal.metricValue }),
        metric: USAGE_PROPOSAL_KIND_METRICS[proposal.kind],
        basis: proposal.basis,
        action: proposal.action,
        followUp: proposal.followUp,
        onPrimary: () =>
          proposal.followUp === "self"
            ? actions.dispatch.usageReview.adoptProposal(target)
            : actions.dispatch.usageReview.runProposal(target),
        onDismiss: () => actions.dispatch.usageReview.dismissProposal(target),
        run: proposalRunView(key, actions),
      }
    }),
  }
}

function proposalTarget(proposal: UsageProposal): Pick<UsageProposal, "kind" | "target"> {
  return { kind: proposal.kind, target: proposal.target }
}

/** 提案の実行の様子を、実行した提案のカードにだけ出す。 */
function proposalRunView(key: string, actions: ProposalActions): UsageProposalRunView {
  const { run } = actions
  if (run.kind === "idle" || run.key !== key) {
    return { kind: "none" }
  }
  if (run.kind === "running") {
    return {
      kind: "running",
      elapsedText: actions.elapsedText(run.startedAt),
      speech: run.speech,
      onInterrupt: actions.interrupt,
    }
  }
  return { kind: "ended", outcome: run.outcome, speech: run.speech }
}

/** フェーズの並び（{@link USAGE_REVIEW_STAGES}）より前は済、いまのフェーズは進行中、後は未着手。最初のフェーズが届くまでは全部未着手。 */
function stageViews(
  progress: UsageReviewProgress,
  summary: ReviewStageSummary,
): readonly UsageReviewStageView[] {
  const currentIndex = progress.kind === "stage" ? USAGE_REVIEW_STAGES.indexOf(progress.stage) : -1
  return USAGE_REVIEW_STAGES.map((stage, index) => ({
    stage,
    label: USAGE_REVIEW_STAGE_LABELS[stage],
    status: index < currentIndex ? "done" : index === currentIndex ? "running" : "pending",
    count: stageCount(stage, summary),
  }))
}

/** モデル・キャッシュ・ツールの3フェーズだけ数を持つ。 */
function stageCount(stage: UsageReviewStage, loaded: ReviewStageSummary): UsageReviewStageCount {
  if (loaded.kind === "none") {
    return { kind: "none" }
  }
  const { summary } = loaded
  if (stage === "model") {
    return { kind: "shown", label: `${String(summary.byModel.length)} モデル` }
  }
  if (stage === "cache") {
    const cacheRead = totalUsage(summary.byModel).cacheReadInputTokens
    return { kind: "shown", label: `読み ${formatCount(cacheRead)}` }
  }
  if (stage === "tool") {
    return { kind: "shown", label: `${String(summary.byTool.length)} 種類` }
  }
  return { kind: "none" }
}

/** `TOKEN_USAGE_DAYS_CHOICES`（1/7/30）に無い日数は集計を引かない。 */
function asTokenUsageDays(days: number): TokenUsageDays | undefined {
  return TOKEN_USAGE_DAYS_CHOICES.find((choice) => choice === days)
}

/**
 * 見直し中のフェーズの右の数を引く集計。
 * 画面が使う集計と同じ手続き（`tokenUsage.summary`）を、いまの期間の選択とは別に引く（同じ日数ならキャッシュを分け合う）。
 */
function useReviewStageSummary(period: ReviewPeriod): ReviewStageSummary {
  const query = useQuery(
    rpc.tokenUsage.summary.queryOptions({
      input: period.kind === "none" ? skipToken : { days: period.days },
      staleTime: 0,
    }),
  )
  return query.data === undefined ? { kind: "none" } : { kind: "known", summary: query.data }
}

/** 「前回の提案（09-16）」の日付部分。この端末のローカルの日で読む。 */
function monthDayLabel(epochMilliseconds: number): string {
  const zoned = zonedDateTime(epochMilliseconds, localTimeZoneId())
  return `${String(zoned.month).padStart(2, "0")}-${String(zoned.day).padStart(2, "0")}`
}

/** 結果の場面の頭に出す日時（`MM-DD HH:MM`。この端末のローカルの日時）。 */
function reviewedAtLabel(epochMilliseconds: number): string {
  const zoned = zonedDateTime(epochMilliseconds, localTimeZoneId())
  return `${monthDayLabel(epochMilliseconds)} ${clockTime(zoned)}`
}

/** 見た期間の一言。1日だけは「今日」、それ以外は「直近 N 日」。 */
function periodLabel(days: number): string {
  return days === 1 ? "今日" : `直近 ${String(days)} 日`
}
