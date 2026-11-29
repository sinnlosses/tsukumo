// `usage_review_result` の引数の zod の形。SDK がこの形で先に検査し、崩れた引数は handler に届かない。
// 欄ごとの `describe` はモデルが読む説明で、形の外の条（範囲・空の欄・分類とボタンの組）は usageReviewViolations が持つ。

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
import { usageProposalKindGuide } from "../../core/review/usage-review-tool.ts"

/** 見直しの期間の引数（`usage_review_stage` と同じ）。 */
export const USAGE_REVIEW_DAYS = z
  .number()
  .int()
  .positive()
  .describe("見た期間。今日を含む直近何日か")

const SHARE_PCT = "単発の大口を除いた恒常の消費を分母にした割合（0〜100）"

const estimateInput = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("estimated"),
      tokens: z.number().int().nonnegative().describe("減らせるトークンの数"),
      sharePct: z.number().describe(`重みなしの${SHARE_PCT}`),
      sharePctByPrice: z
        .number()
        .optional()
        .describe(`API 単価換算の${SHARE_PCT}。換算できなければ省く`),
      bound: z
        .enum(USAGE_PROPOSAL_ESTIMATE_BOUNDS)
        .describe("見積もりの節の bound を写す。estimate（見込み）/ upper（上限）"),
      confidence: z
        .enum(USAGE_PROPOSAL_ESTIMATE_CONFIDENCES)
        .describe("見積もりの節の confidence を写す。推測で書かない"),
    }),
    z.object({
      kind: z.literal("not-estimated"),
      reason: z.string().describe("見積もれない理由の短い語"),
    }),
  ])
  .describe("見積もり。見積もりの節に件があれば estimated、無ければ not-estimated")

const proposalInput = z.object({
  kind: z.enum(USAGE_PROPOSAL_KINDS).describe(usageProposalKindGuide()),
  target: z.string().describe("対象の名前（入れ方は kind の説明のとおり。無ければ空）"),
  category: z
    .enum(USAGE_PROPOSAL_CATEGORIES)
    .describe("分類。setting（設定1行）/ habit（使い方）/ design（設計の変更）"),
  impact: z
    .enum(USAGE_PROPOSAL_IMPACTS)
    .describe("効きめ。large（大）/ medium（中）/ small（小）。見積もりの節の impact を写す"),
  title: z.string().describe("見出し。何を変えるかが分かる短い1行"),
  change: z
    .string()
    .describe("変えるもの。設定の鍵か、ファイル・定義の名前。habit では空、ほかでは必須"),
  estimate: estimateInput,
  loss: z.string().describe("失うもの。短い文。無ければ「なし」"),
  evidence: z
    .object({
      count: z.number().int().nonnegative().describe("根拠の件数"),
      unit: z
        .enum(USAGE_PROPOSAL_EVIDENCE_UNITS)
        .describe("数える単位。turn / session / launch / call"),
      days: USAGE_REVIEW_DAYS,
    })
    .describe("根拠の件数"),
  source: z
    .object({
      kind: z
        .enum(USAGE_PROPOSAL_SOURCE_KINDS)
        .describe("出典の種別。official（公式）/ repository（リポジトリの文書）/ measured（実測）"),
      value: z
        .string()
        .describe("公式の URL・リポジトリの文書のパス・実測なら集計スクリプトの名前"),
    })
    .describe("出典"),
  metricValue: z
    .number()
    .optional()
    .describe(
      "検証指標のこの期間での値（名前と単位は kind の説明のとおり）。測れなければ省く。habit では必須",
    ),
  basis: z.string().describe("根拠。見積もりの仮定と言い分だけ（数は構造の欄に書く）"),
  action: z.string().describe("やること。利用者が何をすればよいか"),
  followUp: z
    .enum(USAGE_PROPOSAL_FOLLOW_UPS)
    .describe(
      "押すボタン。delegate（tsukumo に頼む。その場で設定やファイルを直せば済む）/ task（タスクにする。あとでやる作業）/ self（自分でやった。habit だけ）",
    ),
})

/** `usage_review_result` の引数の形。 */
export const usageReviewResultInputShape = {
  days: USAGE_REVIEW_DAYS,
  headline: z.string().describe("冒頭の一言。キャラクターの口調で、見てきた結果を1〜2文で"),
  proposals: z.array(proposalInput).describe("提案。効きめの大きい順"),
  bursts: z
    .array(
      z.object({
        name: z.string().describe("プラグインの名前"),
        runs: z.number().int().nonnegative().describe("回数"),
        tokens: z.number().int().nonnegative().describe("トークンの数"),
        sharePctByPrice: z.number().describe("期間の API 単価換算の割合（0〜100）"),
      }),
    )
    .describe("単発の大口。無ければ空の並び。提案の件数に数えない"),
  effects: z
    .array(
      z.object({
        kind: z.enum(USAGE_PROPOSAL_KINDS),
        target: z.string(),
        days: USAGE_REVIEW_DAYS,
        currentValue: z.number().optional().describe("検証指標の今の値。測れなければ省く"),
      }),
    )
    .describe(
      "採用した提案の検証指標の今の値。戻り値に並んだ採用した提案ごとに1件。無ければ空の並び",
    ),
}
