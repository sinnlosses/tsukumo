// 結果の場面の提案1枚のカード。常に見せる3行（減る見込み・失うもの・やること）と、畳みの中（変えるもの・根拠の件数・根拠・出典・確かめる数）、
// 下の帯のボタン（主ボタン1つと「見送る」）を並べる。数は届いた欄をそのまま出し、割合や差は計算し直さない。

import clsx from "clsx"
import type { ReactElement } from "react"

import type {
  UsageProposalCategory,
  UsageProposalEstimate,
  UsageProposalEvidence,
  UsageProposalFollowUp,
  UsageProposalImpact,
  UsageProposalMetric,
  UsageProposalSource,
} from "../../../../../../shared/usage/usage-proposal.ts"
import type { UsageProposalRunOutcome } from "../../../../../../shared/usage/usage-review.ts"
import { askLabel } from "../../../../../domain/ask-label.ts"
import { formatCount } from "../../../../../utils/format-count.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { Collapsible } from "../../../../ui/collapsible/collapsible.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type {
  UsageProposalRunView,
  UsageReviewResultProposalView,
} from "../../hooks/use-usage-review.ts"
import styles from "./usage-review-card.module.css"

const DISMISS_LABEL = "見送る"
const STOP_LABEL = "止める"
const IMPACT_BADGE_LABEL = "効きめ"
const MORE_LABEL = "変えるもの・根拠・出典・確かめる数"
const SELF_HINT = "使い方の提案なので頼む中身は無い。やったら押すと、次の見直しで前後を比べる"
const RUN_RUNNING_LABEL = "頼んでいる…"
const NO_CHANGE_LABEL = "なし（設定もファイルも変えない）"

/** 効きめの見出し文字。 */
const IMPACT_LABELS = {
  large: "大",
  medium: "中",
  small: "小",
} as const satisfies Record<UsageProposalImpact, string>

const CATEGORY_LABELS = {
  setting: "設定 1 行",
  habit: "使い方",
  design: "設計の変更",
} as const satisfies Record<UsageProposalCategory, string>

const BOUND_LABELS = {
  upper: "上限",
  estimate: "見込み",
} as const satisfies Record<Extract<UsageProposalEstimate, { kind: "estimated" }>["bound"], string>

const CONFIDENCE_LABELS = {
  high: "高",
  medium: "中",
  low: "低",
} as const satisfies Record<
  Extract<UsageProposalEstimate, { kind: "estimated" }>["confidence"],
  string
>

const EVIDENCE_UNIT_LABELS = {
  turn: "ターン",
  session: "セッション",
  launch: "回の起動",
  call: "回の呼び出し",
} as const satisfies Record<UsageProposalEvidence["unit"], string>

const RUN_OUTCOME_LABELS = {
  succeeded: "済んだ",
  failed: "できなかった",
  interrupted: "止めた",
} as const satisfies Record<UsageProposalRunOutcome, string>

export function UsageProposalCard(props: {
  readonly proposal: UsageReviewResultProposalView
  readonly characterName?: string
  /** 主ボタンを押せない理由。無ければ押せる（結果の場面の「もう一度見てもらう」と同じ理由。見送るは常に押せる）。 */
  readonly blockedReason?: string
}): ReactElement {
  const { proposal, characterName, blockedReason } = props

  return (
    <article className={styles["usage-review-proposal"]}>
      <div className={styles["usage-review-proposal-main"]}>
        <ImpactBadge impact={proposal.impact} />
        <div className={styles["usage-review-proposal-body"]}>
          <h3 className={styles["usage-review-proposal-title"]}>
            {proposal.title}
            <span className={styles["usage-review-proposal-category"]}>
              {CATEGORY_LABELS[proposal.category]}
            </span>
          </h3>
          <p className={styles["usage-review-proposal-line"]}>
            <span className={styles["usage-review-proposal-note-label"]}>減る見込み：</span>
            <EstimateText estimate={proposal.estimate} />
          </p>
          <p className={styles["usage-review-proposal-line"]}>
            <span className={styles["usage-review-proposal-note-label"]}>失うもの：</span>
            {proposal.loss}
          </p>
          <p className={styles["usage-review-proposal-line"]}>
            <span className={styles["usage-review-proposal-note-label"]}>やること：</span>
            {proposal.action}
          </p>
          <Collapsible
            defaultOpen={false}
            chevronPosition="start"
            textSize="label"
            trigger={MORE_LABEL}
          >
            <ProposalFacts proposal={proposal} />
          </Collapsible>
          {proposal.run.kind !== "none" && <ProposalRunRow run={proposal.run} />}
        </div>
      </div>
      <div className={styles["usage-review-proposal-actions"]}>
        {proposal.followUp === "self" && (
          <span className={styles["usage-review-proposal-hint"]}>{SELF_HINT}</span>
        )}
        <Button
          variant="outline"
          size="label"
          pressed="none"
          disabled={blockedReason !== undefined}
          disclosure={{ kind: "none" }}
          title={blockedReason}
          className={styles["usage-review-proposal-primary"]}
          onClick={proposal.onPrimary}
        >
          <Text
            element="span"
            size="label"
            tone="inherit"
            weight="normal"
            className={styles["usage-review-proposal-primary-label"]}
          >
            {followUpLabels(characterName)[proposal.followUp]}
          </Text>
        </Button>
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["usage-review-proposal-dismiss"]}
          onClick={proposal.onDismiss}
        >
          {DISMISS_LABEL}
        </Button>
      </div>
    </article>
  )
}

/** 主ボタンの文言（ボタンは3つに固定）。 */
function followUpLabels(characterName?: string): Readonly<Record<UsageProposalFollowUp, string>> {
  return {
    delegate: askLabel(characterName),
    task: "タスクにする",
    self: "自分でやった",
  }
}

function EstimateText(props: { readonly estimate: UsageProposalEstimate }): ReactElement {
  const { estimate } = props
  if (estimate.kind === "not-estimated") {
    return <>{estimate.reason}</>
  }
  return (
    <>
      <span className={styles["usage-review-num"]}>{`${String(estimate.sharePct)}%`}</span>
      {estimate.sharePctByPrice !== undefined && (
        <>
          （API 単価換算{" "}
          <span
            className={styles["usage-review-num"]}
          >{`${String(estimate.sharePctByPrice)}%`}</span>
          ）
        </>
      )}
      {` · ${BOUND_LABELS[estimate.bound]} · 確かさ ${CONFIDENCE_LABELS[estimate.confidence]}`}
    </>
  )
}

function ProposalFacts(props: { readonly proposal: UsageReviewResultProposalView }): ReactElement {
  const { proposal } = props

  return (
    <dl className={styles["usage-review-facts"]}>
      <dt>変えるもの</dt>
      <dd>
        {proposal.change === "" ? (
          NO_CHANGE_LABEL
        ) : (
          <code className={styles["usage-review-code"]}>{proposal.change}</code>
        )}
      </dd>
      <dt>根拠の件数</dt>
      <dd>{evidenceText(proposal.evidence)}</dd>
      <dt>根拠</dt>
      <dd>{proposal.basis}</dd>
      <dt>出典</dt>
      <dd>
        <SourceText source={proposal.source} />
      </dd>
      <dt>確かめる数</dt>
      <dd>{metricText(proposal.metric, proposal.metricValue)}</dd>
    </dl>
  )
}

function evidenceText(evidence: UsageProposalEvidence): string {
  const count = `${formatCount(evidence.count)} ${EVIDENCE_UNIT_LABELS[evidence.unit]}`
  return `${String(evidence.days)} 日 · ${count}`
}

function metricText(metric: UsageProposalMetric, value?: number): string {
  return value === undefined
    ? metric.label
    : `${metric.label}（いま ${String(value)}${metric.unit}）`
}

/** 公式の出典は URL へのリンク。リポジトリの文書のパスと実測の集計の名前はコードの字で出す。 */
function SourceText(props: { readonly source: UsageProposalSource }): ReactElement {
  const { source } = props
  if (source.kind === "official" && source.value.startsWith("https://")) {
    return (
      <a
        className={styles["usage-review-source-link"]}
        href={source.value}
        target="_blank"
        rel="noreferrer"
      >
        {source.value}
      </a>
    )
  }
  return <code className={styles["usage-review-code"]}>{source.value}</code>
}

function ProposalRunRow(props: {
  readonly run: Exclude<UsageProposalRunView, { readonly kind: "none" }>
}): ReactElement {
  const { run } = props
  const label = run.kind === "running" ? RUN_RUNNING_LABEL : RUN_OUTCOME_LABELS[run.outcome]

  return (
    <div
      className={clsx(
        styles["usage-review-proposal-run"],
        run.kind === "running" && styles["usage-review-proposal-run-running"],
      )}
      aria-busy={run.kind === "running"}
    >
      <span className={styles["usage-review-proposal-run-status"]}>{label}</span>
      {run.kind === "running" && (
        <span className={styles["usage-review-elapsed"]}>{run.elapsedText}</span>
      )}
      {run.speech.kind === "said" && (
        <span className={styles["usage-review-speech"]}>{`「${run.speech.text}」`}</span>
      )}
      {run.kind === "running" && (
        <Button
          variant="outline"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["usage-review-stop"]}
          onClick={run.onInterrupt}
        >
          <Text
            element="span"
            size="label"
            tone="inherit"
            weight="normal"
            className={styles["usage-review-stop-label"]}
          >
            {STOP_LABEL}
          </Text>
        </Button>
      )}
    </div>
  )
}

function ImpactBadge(props: { readonly impact: UsageProposalImpact }): ReactElement {
  const { impact } = props
  const toneClass = {
    large: styles["usage-review-impact-large"],
    medium: styles["usage-review-impact-medium"],
    small: styles["usage-review-impact-small"],
  } as const satisfies Record<UsageProposalImpact, string>

  return (
    <span className={clsx(styles["usage-review-impact"], toneClass[impact])}>
      <span className={styles["usage-review-impact-label"]}>{IMPACT_BADGE_LABEL}</span>
      <Text element="span" size="subheading" tone="inherit" weight="bold" className="">
        {IMPACT_LABELS[impact]}
      </Text>
    </span>
  )
}
