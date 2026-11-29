// 前回の見直しの結果。
// プロセスを起こし直した直後はふだん（`usageReview: { kind: "idle" }`）から始まるので、直前の結果を「前回の提案」として出すのはこの記録の役目。
//
// 持つのは直前の1回だけ。新しい結果が届くたびに丸ごと置き換え、履歴は残さない。
//
// ファイルに触るのはここだけ。置き場は `~/.tsukumo/usage-review.json`。
//
// 会話の文面は書かない。入るのは見直しの結果（`UsageReviewFindings`）だけで、その型にそもそも文面の口が無い。

import { z } from "zod"

import {
  USAGE_PROPOSAL_CATEGORIES,
  USAGE_PROPOSAL_ESTIMATE_BOUNDS,
  USAGE_PROPOSAL_ESTIMATE_CONFIDENCES,
  USAGE_PROPOSAL_EVIDENCE_UNITS,
  USAGE_PROPOSAL_FOLLOW_UPS,
  USAGE_PROPOSAL_IMPACTS,
  USAGE_PROPOSAL_KINDS,
  USAGE_PROPOSAL_SOURCE_KINDS,
} from "../../../../shared/usage/usage-proposal.ts"
import type {
  PreviousUsageReview,
  UsageReviewFindings,
} from "../../../../shared/usage/usage-review.ts"
import { versionedJsonFile } from "../../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../../adapter/tsukumo-home.ts"

/** ファイルの形の版。形を変えたら上げ、古いファイルと見分ける。 */
const PREVIOUS_USAGE_REVIEW_FORMAT_VERSION = 2 satisfies number

const usageProposalSchema = z.object({
  kind: z.enum(USAGE_PROPOSAL_KINDS),
  target: z.string(),
  category: z.enum(USAGE_PROPOSAL_CATEGORIES),
  impact: z.enum(USAGE_PROPOSAL_IMPACTS),
  title: z.string(),
  change: z.string(),
  estimate: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("estimated"),
      tokens: z.number(),
      sharePct: z.number(),
      sharePctByPrice: z.number().optional(),
      bound: z.enum(USAGE_PROPOSAL_ESTIMATE_BOUNDS),
      confidence: z.enum(USAGE_PROPOSAL_ESTIMATE_CONFIDENCES),
    }),
    z.object({ kind: z.literal("not-estimated"), reason: z.string() }),
  ]),
  loss: z.string(),
  evidence: z.object({
    count: z.number(),
    unit: z.enum(USAGE_PROPOSAL_EVIDENCE_UNITS),
    days: z.number(),
  }),
  source: z.object({ kind: z.enum(USAGE_PROPOSAL_SOURCE_KINDS), value: z.string() }),
  metricValue: z.number().optional(),
  basis: z.string(),
  action: z.string(),
  followUp: z.enum(USAGE_PROPOSAL_FOLLOW_UPS),
})

const usageReviewFindingsSchema = z.object({
  days: z.number(),
  headline: z.string(),
  proposals: z.array(usageProposalSchema),
  bursts: z.array(
    z.object({
      name: z.string(),
      runs: z.number(),
      tokens: z.number(),
      sharePctByPrice: z.number(),
    }),
  ),
  effects: z.array(
    z.object({
      kind: z.enum(USAGE_PROPOSAL_KINDS),
      target: z.string(),
      days: z.number(),
      currentValue: z.number().optional(),
      adoption: z.object({
        value: z.number(),
        metric: z.object({ label: z.string(), unit: z.string() }),
        adoptedAt: z.number(),
        via: z.enum(USAGE_PROPOSAL_FOLLOW_UPS),
      }),
    }),
  ),
}) satisfies z.ZodType<UsageReviewFindings>

/** ファイルの本文の形（{@link usageReviewFindingsSchema} に `reviewedAt` を添えたもの）。 */
const previousUsageReviewSchema = z.object({
  reviewedAt: z.number(),
  findings: usageReviewFindingsSchema,
})

/**
 * 前回の結果を読む。
 * ファイルが無い・JSON が壊れている・版や形が違うときは `{ kind: "none" }`（一度も見直していないのと同じ扱い）。
 *
 * `path` の既定は {@link previousUsageReviewPath}。
 */
export function readPreviousUsageReview(
  path: string = previousUsageReviewPath(),
): PreviousUsageReview {
  const stored = previousUsageReviewFile(path).read()
  return stored === undefined
    ? { kind: "none" }
    : { kind: "found", reviewedAt: stored.reviewedAt, findings: stored.findings }
}

/** 結果を書く。直前の1回だけを持つので、丸ごと置き換える（履歴は残さない）。失敗しても例外を投げない。 */
export function writePreviousUsageReview(
  reviewedAt: number,
  findings: UsageReviewFindings,
  path: string = previousUsageReviewPath(),
): void {
  previousUsageReviewFile(path).write({ reviewedAt, findings })
}

function previousUsageReviewFile(path: string) {
  return versionedJsonFile({
    version: PREVIOUS_USAGE_REVIEW_FORMAT_VERSION,
    schema: previousUsageReviewSchema,
    path,
  })
}

/** 書き込んでよいのはこの1ファイルだけ。 */
function previousUsageReviewPath(): string {
  return tsukumoHomePath("previousUsageReview")
}
