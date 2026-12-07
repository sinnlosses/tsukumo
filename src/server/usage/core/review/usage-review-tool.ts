// 見直しを受け取る2つのツールの決まりごと。
// ここにあるのはツールの名前・説明文と、受け付けるかを決めて受け付けた呼び出しをイベントにする窓口（`createUsageReviewIntake`）。
//
// 引数の形（型・列挙・整数）は zod の形で SDK が先に検査する（崩れていれば handler は呼ばれず、SDK が理由を `isError` 付きで返す）。
// ここで見るのは形の外の条（空の欄・件数・識別子の重なり・見送った提案・分類とボタンや change の組・割合の範囲・効果の欄）だけ。

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import {
  USAGE_PROPOSAL_KIND_METRICS,
  USAGE_PROPOSAL_KIND_TARGETS,
  USAGE_PROPOSAL_KINDS,
  type UsageProposal,
  usageProposalKey,
} from "../../../../shared/usage/usage-proposal.ts"
import {
  USAGE_REVIEW_STAGE_LABELS,
  USAGE_REVIEW_STAGES,
  type UsageProposalEffectReading,
  type UsageReviewFindings,
  type UsageReviewStage,
} from "../../../../shared/usage/usage-review.ts"
import {
  type ReadUsageDiagnosis,
  UNAVAILABLE_USAGE_DIAGNOSIS,
  type UsageDiagnosisReading,
} from "../../../session-driver/core/usage-diagnosis.ts"
import { buildUsageProposalEffects, usageAdoptionLines } from "./usage-adoption-line-list.ts"
import { usageDiagnosisLines } from "./usage-diagnosis-line-list.ts"
import type { UsageProposalAdoption } from "./usage-proposal-adoption-record.ts"

/** フェーズの進みを受け取るツールの名前。 */
export const USAGE_REVIEW_STAGE_TOOL_NAME = "usage_review_stage"

/** 結果を受け取るツールの名前。 */
export const USAGE_REVIEW_RESULT_TOOL_NAME = "usage_review_result"

/** 1回の見直しで渡せる提案の上限（スキルの「効きの大きい順に3〜5件」に揃える）。 */
const MAX_USAGE_PROPOSALS = 5

/** モデルに見せる `usage_review_stage` の説明。いつ呼ぶかをここに書く（スキルの手順はこれを前提にする）。 */
export const USAGE_REVIEW_STAGE_TOOL_DESCRIPTION =
  "トークン消費の減らし方の見直し（スキル tsukumo:token-usage-diet）で、フェーズに入るたびに呼ぶ。" +
  "最初のフェーズに入るときに必ず呼ぶ（この呼び出しで画面が「見直し中」になる）。" +
  `フェーズは ${USAGE_REVIEW_STAGES.join(" → ")} の順。` +
  "戻り値に利用者が見送った提案の識別子（種類:対象）が並んだら、その提案は usage_review_result に入れない。" +
  "戻り値にタスク運用なしと出たら、提案の followUp に task を使わない。" +
  "戻り値に採用した提案が並んだら、同じ期間で検証指標の今の値を測り、usage_review_result の effects に1件ずつ書く。" +
  "戻り値に Claude Code の診断の行が並んだら、スキルの対応表の読み方に従う。" +
  "見直し以外では呼ばない。"

/** モデルに見せる `usage_review_result` の説明。 */
export const USAGE_REVIEW_RESULT_TOOL_DESCRIPTION =
  "見直しの結果を1回で渡す。tsukumo が提案のカードとして描く。見直し案をまとめ終えたときに呼ぶ。" +
  `提案は効きめの大きい順に${MAX_USAGE_PROPOSALS}件まで（単発の大口 bursts と効果 effects は数えない）。同じ種類と対象の組を2度入れない。` +
  "分類とボタンは組で決まる: habit（使い方）は followUp を self にし、change を空にし、metricValue を必ず書く。setting・design は followUp を delegate か task にし、change を書く。" +
  "割合は 0〜100。effects は戻り値に並んだ採用した提案ごとに1件。無ければ空の並び。" +
  "受け付けられないときは理由が返るので、直して呼び直す。"

/** `stage` の引数の説明（フェーズの名前と見出しの対応）。 */
export function usageReviewStageGuide(): string {
  const guide = USAGE_REVIEW_STAGES.map(
    (stage) => `${stage}（${USAGE_REVIEW_STAGE_LABELS[stage]}）`,
  ).join(" / ")
  return `いま入ったフェーズ。${guide}`
}

/** 提案の `kind` の引数の説明（種類ごとに `target` へ何を入れるかと、`metricValue` に書く検証指標）。 */
export function usageProposalKindGuide(): string {
  const guide = USAGE_PROPOSAL_KINDS.map((kind) => {
    const metric = USAGE_PROPOSAL_KIND_METRICS[kind]
    return `${kind}（target: ${USAGE_PROPOSAL_KIND_TARGETS[kind]}。metricValue: ${metric.label}〔${metric.unit}〕）`
  }).join(" / ")
  return `提案の種類。${guide}`
}

/** 結果の handler の判定。`rejected` の `text` はそのまま戻り値になる。 */
export type UsageReviewVerdict =
  | { readonly kind: "accepted" }
  | { readonly kind: "rejected"; readonly text: string }

/**
 * `usage_review_result` の引数。結果（{@link UsageReviewFindings}）との違いは `effects` で、
 * スキルが書くのは測った読みだけ、採用時の値は tsukumo が受け付けで添える。
 */
export type UsageReviewSubmission = Omit<UsageReviewFindings, "effects"> & {
  readonly effects: readonly UsageProposalEffectReading[]
}

/** 2つのツールの handler が呼ぶ窓口。 */
export type UsageReviewIntake = {
  /** フェーズに入った。`usage-review-stage` を流し、戻り値の文面（見送った提案の一覧とタスク運用の有無つき）を返す。 */
  readonly enterStage: (
    stage: UsageReviewStage,
    days: number,
    readDiagnosis?: ReadUsageDiagnosis,
  ) => Promise<string>
  /** 結果を受け付けるか決め、受け付けたら `usage-review-result` を流す。 */
  readonly submit: (submission: UsageReviewSubmission) => Promise<UsageReviewVerdict>
}

/** 採用の記録の読み書きの口。省くと採用の追跡をしない。 */
export type UsageReviewAdoptions = {
  readonly read: () => readonly UsageProposalAdoption[]
  readonly remove: (keys: readonly string[]) => void
}

/**
 * {@link UsageReviewIntake} を1つ作る。
 * `dismissedKeys` は利用者が見送った提案の識別子（`usageProposalKey`）を呼ぶたびに読み直す口（見直しの途中で見送りが増えても効く）。
 * `hasTaskOperation` は起動先のプロジェクトにタスク運用があるかを呼ぶたびに読み直す口で、無ければ `followUp: "task"` の提案を断る。
 * `adoptions` の記録は最初のフェーズ（`model`）に入ったときに1回だけ読み、その一覧がこの見直しの追跡の対象になる。
 */
export function createUsageReviewIntake(
  dismissedKeys: () => readonly string[],
  hasTaskOperation: () => Promise<boolean>,
  onEvent: (event: SessionEvent) => void,
  adoptions?: UsageReviewAdoptions,
): UsageReviewIntake {
  let handedOver: readonly UsageProposalAdoption[] = []
  return {
    enterStage: async (stage, days, readDiagnosis) => {
      onEvent({ kind: "usage-review-stage", stage, days })
      const diagnosis =
        stage === "proposal" && readDiagnosis !== undefined ? await readDiagnosis(days) : undefined
      if (stage === "model") {
        handedOver = adoptions?.read() ?? []
      }
      return usageReviewStageReply(
        dismissedKeys(),
        await hasTaskOperation(),
        diagnosis,
        stage === "model" ? handedOver : [],
      )
    },
    submit: async (submission) => {
      const violations = usageReviewViolations(
        submission,
        dismissedKeys(),
        await hasTaskOperation(),
        handedOver,
      )
      if (violations.length > 0) {
        return { kind: "rejected", text: usageReviewRejectionText(violations) }
      }
      const findings: UsageReviewFindings = {
        ...submission,
        effects: buildUsageProposalEffects(submission.effects, handedOver),
      }
      onEvent({ kind: "usage-review-result", findings })
      adoptions?.remove(handedOver.map(usageProposalKey))
      return { kind: "accepted" }
    },
  }
}

/** 形の外の条の違反1つ。`count` は違反の数で、モデルが書いた文面は持たない（差し戻しの文面に写さない）。 */
type UsageReviewViolation =
  | { readonly kind: "blank-headline" }
  | { readonly kind: "too-many-proposals"; readonly count: number }
  | { readonly kind: "blank-field"; readonly count: number }
  | { readonly kind: "duplicate-key"; readonly count: number }
  | { readonly kind: "dismissed"; readonly count: number }
  | { readonly kind: "task-without-operation"; readonly count: number }
  | { readonly kind: "category-follow-up"; readonly count: number }
  | { readonly kind: "habit-without-metric"; readonly count: number }
  | { readonly kind: "category-change"; readonly count: number }
  | { readonly kind: "share-out-of-range"; readonly count: number }
  | { readonly kind: "effect-missing"; readonly count: number }
  | { readonly kind: "effect-unknown"; readonly count: number }
  | { readonly kind: "adopted-proposal"; readonly count: number }

function usageReviewViolations(
  findings: UsageReviewSubmission,
  dismissed: readonly string[],
  taskOperation: boolean,
  adoptions: readonly UsageProposalAdoption[],
): readonly UsageReviewViolation[] {
  const { proposals } = findings
  const keys = proposals.map(usageProposalKey)
  const adoptedKeys = adoptions.map(usageProposalKey)
  const effectKeys = findings.effects.map(usageProposalKey)
  const countOf = (predicate: (proposal: UsageProposal) => boolean): number =>
    proposals.filter(predicate).length
  // 1件は提案か単発の大口1つで、割合が1つでも外れていれば数える
  const shareGroups = [
    ...proposals.map((proposal) =>
      proposal.estimate.kind === "estimated"
        ? [proposal.estimate.sharePct, proposal.estimate.sharePctByPrice ?? 0]
        : [],
    ),
    ...findings.bursts.map((burst) => [burst.sharePctByPrice]),
  ]
  const counted = [
    { kind: "too-many-proposals", count: proposals.length },
    { kind: "blank-field", count: countOf((proposal) => blankFields(proposal).length > 0) },
    { kind: "duplicate-key", count: keys.length - new Set(keys).size },
    { kind: "dismissed", count: keys.filter((key) => dismissed.includes(key)).length },
    {
      kind: "task-without-operation",
      count: taskOperation ? 0 : countOf((proposal) => proposal.followUp === "task"),
    },
    {
      kind: "category-follow-up",
      count: countOf(
        (proposal) => (proposal.category === "habit") !== (proposal.followUp === "self"),
      ),
    },
    {
      kind: "habit-without-metric",
      count: countOf(
        (proposal) => proposal.category === "habit" && proposal.metricValue === undefined,
      ),
    },
    {
      kind: "category-change",
      count: countOf(
        (proposal) => (proposal.category === "habit") !== (proposal.change.trim() === ""),
      ),
    },
    {
      kind: "share-out-of-range",
      count: shareGroups.filter((group) => group.some((pct) => pct < 0 || pct > 100)).length,
    },
    {
      kind: "effect-missing",
      count: adoptedKeys.filter((key) => !effectKeys.includes(key)).length,
    },
    {
      kind: "effect-unknown",
      count: findings.effects.filter(
        (effect, index) =>
          effectKeys.indexOf(usageProposalKey(effect)) !== index ||
          adoptions.find((entry) => usageProposalKey(entry) === usageProposalKey(effect))?.days !==
            effect.days,
      ).length,
    },
    { kind: "adopted-proposal", count: keys.filter((key) => adoptedKeys.includes(key)).length },
  ] as const satisfies readonly UsageReviewViolation[]

  return [
    ...(findings.headline.trim() === "" ? [{ kind: "blank-headline" } as const] : []),
    ...counted.filter((violation) => violation.count > VIOLATION_THRESHOLDS[violation.kind]),
  ]
}

/** 違反にしない上限（これを超えたら違反）。 */
const VIOLATION_THRESHOLDS = {
  "too-many-proposals": MAX_USAGE_PROPOSALS,
  "blank-field": 0,
  "duplicate-key": 0,
  dismissed: 0,
  "task-without-operation": 0,
  "category-follow-up": 0,
  "habit-without-metric": 0,
  "category-change": 0,
  "share-out-of-range": 0,
  "effect-missing": 0,
  "effect-unknown": 0,
  "adopted-proposal": 0,
} as const satisfies Record<Exclude<UsageReviewViolation["kind"], "blank-headline">, number>

/** 提案の空の欄。見積もれないときの理由も欄に数える。 */
function blankFields(proposal: UsageProposal): readonly string[] {
  return [
    proposal.title,
    proposal.basis,
    proposal.action,
    proposal.loss,
    proposal.source.value,
    ...(proposal.estimate.kind === "not-estimated" ? [proposal.estimate.reason] : []),
  ].filter((field) => field.trim() === "")
}

function usageReviewRejectionText(violations: readonly UsageReviewViolation[]): string {
  return [
    "見直しの結果を受け付けられない。直して `usage_review_result` を呼び直すこと:",
    ...violations.map((violation) => `- ${violationLine(violation)}`),
  ].join("\n")
}

function violationLine(violation: UsageReviewViolation): string {
  switch (violation.kind) {
    case "blank-headline":
      return "`headline` が空。冒頭の一言を書く"
    case "too-many-proposals":
      return `提案が${violation.count}件ある。効きめの大きい順に${MAX_USAGE_PROPOSALS}件までに絞る`
    case "blank-field":
      return `\`title\` / \`basis\` / \`action\` / \`loss\` / \`source.value\` / \`estimate.reason\` のどれかが空の提案が${violation.count}件ある。空の欄に中身を書く（失うものが無ければ \`loss\` は「なし」）`
    case "duplicate-key":
      return `同じ \`kind\` と \`target\` の組が${violation.count}件重なっている。1件にまとめる`
    case "dismissed":
      return `利用者が見送った提案が${violation.count}件入っている。\`usage_review_stage\` の戻り値に並んだ組は除く`
    case "task-without-operation":
      return `タスク運用が無いのに \`followUp\` が \`task\` の提案が${violation.count}件ある。\`delegate\` にする`
    case "category-follow-up":
      return `\`category\` と \`followUp\` の組が合わない提案が${violation.count}件ある。\`habit\` は \`self\`、\`setting\`・\`design\` は \`delegate\` か \`task\` にする`
    case "habit-without-metric":
      return `\`category\` が \`habit\` なのに \`metricValue\` が無い提案が${violation.count}件ある。検証指標の今の値を書く（測れないなら提案に入れない）`
    case "category-change":
      return `\`category\` と \`change\` が合わない提案が${violation.count}件ある。\`habit\` は \`change\` を空に、\`setting\`・\`design\` は変える設定の鍵かファイル・定義の名前を書く`
    case "share-out-of-range":
      return `割合（\`estimate.sharePct\`・\`estimate.sharePctByPrice\`・\`bursts\` の \`sharePctByPrice\`）が 0〜100 の外にあるものが${violation.count}件ある。集計の見積もりの節の値をそのまま写す`
    case "effect-missing":
      return `採用した提案の効果が \`effects\` に無いものが${violation.count}件ある。\`effects\` に入れる提案は \`usage_review_stage\` の戻り値に並んだ採用した提案すべてで、日数は行の日数と同じにする。測れない指標は \`currentValue\` を省く`
    case "effect-unknown":
      return `\`effects\` に、渡した採用した提案に無い・重なっている・日数が行と違うものが${violation.count}件ある。\`effects\` に入れる提案は \`usage_review_stage\` の戻り値に並んだ採用した提案すべてで、日数は行の日数と同じにする。測れない指標は \`currentValue\` を省く`
    case "adopted-proposal":
      return `採用した提案と同じ識別子の提案が${violation.count}件入っている。\`usage_review_stage\` の戻り値に並んだ組は \`proposals\` から除く`
  }
}

/**
 * `usage_review_stage` の戻り値。見送った提案が無く、タスク運用があり、診断が付かなければ `"ok"` だけ。
 * 並べるのは tsukumo が記録した識別子・設定から読んだ有無・`proposal` のフェーズで取れた診断の数と語だけで、画面の状態は載せない。
 */
function usageReviewStageReply(
  dismissed: readonly string[],
  taskOperation: boolean,
  diagnosis: UsageDiagnosisReading = UNAVAILABLE_USAGE_DIAGNOSIS,
  adoptions: readonly UsageProposalAdoption[] = [],
): string {
  return [
    "ok",
    ...(dismissed.length === 0
      ? []
      : [
          "利用者が見送った提案（種類:対象）。usage_review_result に入れない:",
          ...dismissed.map((key) => `- ${key}`),
        ]),
    ...(taskOperation ? [] : [NO_TASK_OPERATION_LINE]),
    ...usageAdoptionLines(adoptions),
    ...(diagnosis.kind === "ready" ? usageDiagnosisLines(diagnosis.diagnosis) : []),
  ].join("\n")
}

const NO_TASK_OPERATION_LINE =
  "タスク運用なし（起動先の .beads が読めない）。提案の followUp は delegate だけにする"
