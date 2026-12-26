// 「減らし方を見てもらう」区画（ふだん・見直し中・結果）の器。
//
// フェーズの印（済 = ✓、進行中は回る「…」、未着手は ○）は、帯の「いまの作業」の一覧と同じ文字に揃える。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { UsageProposalFollowUp } from "../../../../../../shared/usage/usage-proposal.ts"
import type {
  UsageProposalEffect,
  UsageReviewBurst,
} from "../../../../../../shared/usage/usage-review.ts"
import { localTimeZoneId, zonedDateTime } from "../../../../../utils/clock.ts"
import { formatCount } from "../../../../../utils/format-count.ts"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import type {
  UsageReviewStageStatus,
  UsageReviewStageView,
  UseUsageReviewResult,
} from "../../hooks/use-usage-review.ts"
import { UsageProposalCard } from "./usage-proposal-card.tsx"
import styles from "./usage-review-card.module.css"

const SECTION_LABEL = "減らし方を見てもらう"
const IDLE_NOTE =
  "直近の使い方（モデル・ツール・キャッシュ・コンテキスト）から、効きそうな見直しを挙げます。" +
  "見るだけで、設定は変えません。"
const START_LABEL = "減らし方を見てもらう"
const PREVIOUS_LABEL_PREFIX = "前回の提案"
const RUNNING_HEADING = "見直し中…"
const STOP_LABEL = "止める"
const CONTINUES_NOTE = "ほかの画面に移っても続きます。"
const RETRY_LABEL = "もう一度見てもらう"
const CLOSE_LABEL = "閉じる"
const EMPTY_PROPOSALS_NOTE = "いま出せる提案は無い。"
const EFFECTS_LABEL = "前に採用した提案のいま"
const EFFECT_UNMEASURED_LABEL = "測れなかった"
const BURST_LABEL = "1 回きりの大口"
const BURST_EXCLUDED_NOTE = "提案の割合は、これを除いた恒常の消費で数えた"

type UsageReviewCardProps = {
  readonly review: UseUsageReviewResult
}

export function UsageReviewCard(props: UsageReviewCardProps): ReactElement {
  const { review } = props

  if (review.kind === "running") {
    return <RunningReviewCard review={review} />
  }
  if (review.kind === "result") {
    return <ResultReviewCard review={review} />
  }
  return <IdleReviewCard review={review} />
}

function IdleReviewCard(props: {
  readonly review: Extract<UseUsageReviewResult, { readonly kind: "idle" }>
}): ReactElement {
  const { review } = props

  return (
    <section
      aria-label={SECTION_LABEL}
      className={clsx(styles["usage-review"], styles["usage-review-invite"])}
    >
      <CharacterFace
        url={review.face.url}
        alt={review.face.alt}
        className={styles["usage-review-face"]}
      />
      <VStack
        element="div"
        name={{ kind: "none" }}
        gap="xs"
        align="stretch"
        justify="start"
        wrap="nowrap"
        className={styles["usage-review-body"]}
      >
        <span className={styles["usage-review-heading"]}>{idleHeading(review.characterName)}</span>
        <span className={styles["usage-review-note"]}>{IDLE_NOTE}</span>
      </VStack>
      <div className={styles["usage-review-actions"]}>
        <Button
          variant="primary"
          size="action"
          pressed="none"
          disabled={review.start.kind === "blocked"}
          disclosure={{ kind: "none" }}
          className={styles["usage-review-start"]}
          onClick={review.onStart}
        >
          <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
            {START_LABEL}
          </Text>
        </Button>
        {review.start.kind === "blocked" && (
          <p className={styles["usage-review-blocked"]}>{review.start.reason}</p>
        )}
        {review.previousReview.kind === "found" && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className=""
            onClick={review.previousReview.onOpen}
          >
            {`${PREVIOUS_LABEL_PREFIX}（${review.previousReview.dateLabel}）`}
          </Button>
        )}
      </div>
    </section>
  )
}

function RunningReviewCard(props: {
  readonly review: Extract<UseUsageReviewResult, { readonly kind: "running" }>
}): ReactElement {
  const { review } = props
  const doneCount = review.stages.filter((stage) => stage.status === "done").length
  const progressPercent = ((doneCount + 0.5) / review.stages.length) * 100

  return (
    <section
      aria-label={SECTION_LABEL}
      aria-busy="true"
      className={clsx(styles["usage-review"], styles["usage-review-running"])}
    >
      <div className={styles["usage-review-running-head"]}>
        <CharacterFace
          url={review.face.url}
          alt={review.face.alt}
          className={styles["usage-review-face"]}
        />
        <VStack
          element="div"
          name={{ kind: "none" }}
          gap="xs"
          align="stretch"
          justify="start"
          wrap="nowrap"
          className={styles["usage-review-body"]}
        >
          <span className={styles["usage-review-heading"]}>{RUNNING_HEADING}</span>
          {review.speech.kind === "said" && (
            <span className={styles["usage-review-speech"]}>{`「${review.speech.text}」`}</span>
          )}
        </VStack>
        <span className={styles["usage-review-elapsed"]}>{review.elapsedText}</span>
        <Button
          variant="outline"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["usage-review-stop"]}
          onClick={review.onInterrupt}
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
      </div>

      <div className={styles["usage-review-progress"]}>
        <div
          className={styles["usage-review-progress-fill"]}
          style={{ "--usage-review-progress": `${String(progressPercent)}%` }}
        />
      </div>

      <ul className={styles["usage-review-stages"]}>
        {review.stages.map((stage) => (
          <StageRow key={stage.stage} stage={stage} />
        ))}
      </ul>

      <span className={styles["usage-review-continues"]}>{CONTINUES_NOTE}</span>
    </section>
  )
}

function StageRow(props: { readonly stage: UsageReviewStageView }): ReactElement {
  const { stage } = props
  const classes = clsx(
    styles["usage-review-stage"],
    stage.status === "done" && styles["usage-review-stage-done"],
    stage.status === "running" && styles["usage-review-stage-running"],
  )

  return (
    <li className={classes}>
      <span
        className={clsx(
          styles["usage-review-stage-mark"],
          stage.status === "running" && styles["usage-review-stage-mark-running"],
        )}
        aria-hidden="true"
      >
        {stageMark(stage.status)}
      </span>
      <Text
        element="span"
        size="inherit"
        tone="inherit"
        weight="inherit"
        className={styles["usage-review-stage-label"]}
      >
        {stage.label}
      </Text>
      {stage.count.kind === "shown" && (
        <span className={styles["usage-review-stage-count"]}>{stage.count.label}</span>
      )}
    </li>
  )
}

function stageMark(status: UsageReviewStageStatus): string {
  if (status === "done") {
    return "✓"
  }
  return status === "running" ? "…" : "○"
}

function ResultReviewCard(props: {
  readonly review: Extract<UseUsageReviewResult, { readonly kind: "result" }>
}): ReactElement {
  const { review } = props
  const blockedReason = review.retry.kind === "blocked" ? review.retry.reason : undefined

  return (
    <section
      aria-label={SECTION_LABEL}
      className={clsx(styles["usage-review"], styles["usage-review-result"])}
    >
      <div className={styles["usage-review-result-head"]}>
        <CharacterFace
          url={review.face.url}
          alt={review.face.alt}
          className={styles["usage-review-face"]}
        />
        <div className={styles["usage-review-result-bubble"]}>
          {review.characterName !== undefined && (
            <Text
              element="span"
              size="label"
              tone="accent"
              weight="bold"
              className={styles["usage-review-result-bubble-label"]}
            >
              {review.characterName}
            </Text>
          )}
          <p className={styles["usage-review-result-bubble-text"]}>{review.headline}</p>
        </div>
        <div className={styles["usage-review-result-meta"]}>
          <span
            className={styles["usage-review-result-timestamp"]}
          >{`${review.reviewedAtLabel} · ${review.periodLabel}`}</span>
          {review.close.kind === "shown" && (
            <Button
              variant="ghost"
              size="label"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              className=""
              onClick={review.close.onClose}
            >
              {CLOSE_LABEL}
            </Button>
          )}
          <Button
            variant="outline"
            size="label"
            pressed="none"
            disabled={blockedReason !== undefined}
            disclosure={{ kind: "none" }}
            title={blockedReason}
            className={styles["usage-review-retry"]}
            onClick={review.onRetry}
          >
            <Text
              element="span"
              size="label"
              tone="inherit"
              weight="normal"
              className={styles["usage-review-retry-label"]}
            >
              {RETRY_LABEL}
            </Text>
          </Button>
          {blockedReason !== undefined && (
            <p className={styles["usage-review-blocked"]}>{blockedReason}</p>
          )}
        </div>
      </div>

      {review.effects.length > 0 && (
        <AdoptedEffects effects={review.effects} characterName={review.characterName} />
      )}

      {review.proposals.length === 0 ? (
        <p className={styles["usage-review-note"]}>{EMPTY_PROPOSALS_NOTE}</p>
      ) : (
        <div className={styles["usage-review-proposals"]}>
          {review.proposals.map((proposal) => (
            <UsageProposalCard
              key={proposal.key}
              proposal={proposal}
              characterName={review.characterName}
              blockedReason={blockedReason}
            />
          ))}
        </div>
      )}

      {review.bursts.map((burst) => (
        <BurstNote key={burst.name} burst={burst} />
      ))}
    </section>
  )
}

/** 採用した提案の前後。「前に採用した提案のいま」を区画の頭（吹き出しの下）に1か所だけ出す。 */
function AdoptedEffects(props: {
  readonly effects: readonly UsageProposalEffect[]
  readonly characterName?: string
}): ReactElement {
  const { effects, characterName } = props
  const viaLabels = adoptionViaLabels(characterName)

  return (
    <section className={styles["usage-review-effects"]} aria-label={EFFECTS_LABEL}>
      <h3 className={styles["usage-review-effects-title"]}>{EFFECTS_LABEL}</h3>
      {effects.map((effect) => (
        <div key={`${effect.kind}:${effect.target}`} className={styles["usage-review-effect"]}>
          <span className={styles["usage-review-effect-name"]}>{effect.adoption.metric.label}</span>
          <span className={styles["usage-review-effect-delta"]}>
            {`${String(effect.adoption.value)}${effect.adoption.metric.unit} → `}
            {effect.currentValue === undefined
              ? EFFECT_UNMEASURED_LABEL
              : `${String(effect.currentValue)}${effect.adoption.metric.unit}`}
          </span>
          <span className={styles["usage-review-effect-sub"]}>
            {`${adoptedOnLabel(effect.adoption.adoptedAt)} に${viaLabels[effect.adoption.via]} · どちらも直近 ${String(effect.days)} 日`}
          </span>
        </div>
      ))}
    </section>
  )
}

/** 単発の大口の1行。提案の割合はこれを除いた恒常の消費で数えている、という注記を添える。 */
function BurstNote(props: { readonly burst: UsageReviewBurst }): ReactElement {
  const { burst } = props

  return (
    <p className={styles["usage-review-burst"]}>
      <b>{BURST_LABEL}</b>
      <span>
        {`${burst.name} を ${String(burst.runs)} 回 · ${formatCount(burst.tokens)} トークン（期間の ${String(burst.sharePctByPrice)}%）`}
      </span>
      <span>{BURST_EXCLUDED_NOTE}</span>
    </p>
  )
}

function idleHeading(characterName?: string): string {
  return characterName === undefined
    ? "減らし方を見てもらう"
    : `${characterName}に減らし方を見てもらう`
}

function adoptionViaLabels(
  characterName?: string,
): Readonly<Record<UsageProposalFollowUp, string>> {
  return {
    delegate: characterName === undefined ? "頼んだ" : `${characterName}に頼んだ`,
    task: "タスクにした",
    self: "自分でやった",
  }
}

function adoptedOnLabel(epochMilliseconds: number): string {
  const zoned = zonedDateTime(epochMilliseconds, localTimeZoneId())
  return `${String(zoned.month).padStart(2, "0")}-${String(zoned.day).padStart(2, "0")}`
}
