// プラン使用量（5時間枠・7日間枠・モデルごとの7日間枠それぞれの、いまの使用率と戻る時刻）。
// SDK の形をそのまま運ばず、画面が要る枠だけに写したのがここの型。
// SDK の戻り値（`usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET()`）からの写しと検証は `readPlanUsage` が1箇所で行う。

import { z } from "zod"

/**
 * 1つの枠（5時間枠 / 7日間枠）の使用状況。
 * SDK が `null` を返す・欄が無いときは `undefined`（外の世界の「無い」をそのまま写す。`docs/coding-standards.md`「「無いかもしれない」値」が認める例外）。
 */
export type PlanUsageWindow = {
  /** 使用率（0〜100の百分率。SDK の説明どおり）。 */
  readonly utilization?: number
  /** 戻る時刻（エポックミリ秒。SDK は ISO 8601 の文字列で送る）。 */
  readonly resetsAt?: number
}

/** モデルごとの7日間枠1つ。`name` はサーバが付けた枠の名前（`Fable` など）。 */
export type PlanUsageModelWindow = PlanUsageWindow & {
  readonly name: string
}

/**
 * 5時間枠・7日間枠と、モデルごとの7日間枠。
 * モデルごとの枠はサーバが知らせた分だけで、知らせが無ければ空。
 */
export type PlanUsage = {
  readonly fiveHour: PlanUsageWindow
  readonly sevenDay: PlanUsageWindow
  readonly modelWindows: readonly PlanUsageModelWindow[]
}

/**
 * プラン使用量の問い合わせの結果。3つに割るのは、画面ですることが違うから。
 * `unavailable` は再読み込みで直る見込みがある（口が落ちた・429 など）。
 * `not-applicable` は claude.ai の契約でない（API キーなど）か、契約の種類がまだ無いとき。
 */
export type PlanUsageReport =
  | {
      readonly kind: "ready"
      readonly usage: PlanUsage
      /** 読めた時刻（エポックミリ秒）。サーバが今取ったのでない値（休止中に返す、最後に読めた値）にだけ付く。 */
      readonly takenAt?: number
    }
  | { readonly kind: "unavailable" }
  /** 休止中で、返せる読めた値が無い。失敗ではなく、依頼を送ると取り直す。 */
  | { readonly kind: "hibernating" }
  | { readonly kind: "not-applicable" }

/** 取れなかった（落ちた・読めない）ときの結果。再読み込みで直る見込みがある。 */
export const UNAVAILABLE_PLAN_USAGE = { kind: "unavailable" } satisfies PlanUsageReport

/** 休止中で読めた値が無いときの結果。 */
export const HIBERNATING_PLAN_USAGE = { kind: "hibernating" } satisfies PlanUsageReport

/** claude.ai の契約でないときの結果（API キーなど）。再読み込みしても変わらない。 */
export const NOT_APPLICABLE_PLAN_USAGE = { kind: "not-applicable" } satisfies PlanUsageReport

const planUsageWindowSchema = z.object({
  utilization: z.number().optional(),
  resetsAt: z.number().optional(),
})

/** 配る形そのもの。 */
export const planUsageReportSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ready"),
    usage: z.object({
      fiveHour: planUsageWindowSchema,
      sevenDay: planUsageWindowSchema,
      modelWindows: z.array(planUsageWindowSchema.extend({ name: z.string() })).readonly(),
    }),
    takenAt: z.number().optional(),
  }),
  z.object({ kind: z.literal("unavailable") }),
  z.object({ kind: z.literal("hibernating") }),
  z.object({ kind: z.literal("not-applicable") }),
]) satisfies z.ZodType<PlanUsageReport>
