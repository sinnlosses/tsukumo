// プラン使用量を SDK の実験中の口に問い合わせ、画面が要る形（`PlanUsageReport`）へ写す。
// 見直しの問い合わせ向けに、同じ口から診断（`UsageDiagnosis`）も読む。
// 実験中の名前（`usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET`）を呼ぶのはここ1本に閉じる（`docs/research/plan-usage.md`「論点1」）。

import { z } from "zod"

import {
  NOT_APPLICABLE_PLAN_USAGE,
  type PlanUsageReport,
  type PlanUsageWindow,
  UNAVAILABLE_PLAN_USAGE,
} from "../../../../shared/usage/plan-usage.ts"
import type { UsageFailurePlace } from "../../core/session-driver.ts"
import {
  USAGE_ATTRIBUTION_KINDS,
  USAGE_FACTOR_KEYS,
  type UsageAttributionKind,
  UNAVAILABLE_USAGE_DIAGNOSIS,
  type UsageDiagnosisReading,
  type UsageDiagnosisWindow,
} from "../../core/usage-diagnosis.ts"

/**
 * {@link readPlanUsage} が要る口だけを写した形。
 * `query()` の戻り値そのものを引数に取らないのは、本物のセッションを起こさずに写しを検査できるようにするため。
 */
type PlanUsageSource = {
  readonly usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: (opts: {
    readonly skipBehaviors?: boolean
  }) => Promise<unknown>
}

const DIAGNOSIS_ATTRIBUTION_LIMIT = 5
const DIAGNOSIS_NAME_LIMIT = 80

const factorKeySchema = z.enum(USAGE_FACTOR_KEYS)
const recommendationKeySchema = z.union([factorKeySchema, z.enum(USAGE_ATTRIBUTION_KINDS)])
const factorSchema = z.object({ key: factorKeySchema, pct: z.number(), count: z.number() })
const recommendationSchema = z.object({ key: recommendationKeySchema, pct: z.number() })
const attributionSchema = z.object({ name: z.string(), pct: z.number() })
const lenientList = z
  .array(z.unknown())
  .nullish()
  .transform((list) => list ?? [])

/** 推奨の `title`・`detail` と `fix` は欄ごと読まない。 */
const sdkDiagnosisWindowSchema = z.object({
  request_count: z.number(),
  session_count: z.number(),
  behaviors: lenientList,
  recommendations: lenientList,
  agents: lenientList,
  skills: lenientList,
  plugins: lenientList,
  mcp_servers: lenientList,
})

const sdkDiagnosisSchema = z.object({
  behaviors: z.record(z.string(), z.unknown()),
})

const rateLimitWindowSchema = z
  .object({ utilization: z.number().nullable(), resets_at: z.string().nullable() })
  .nullable()
  .optional()

const modelScopedWindowSchema = z.object({
  display_name: z.string(),
  utilization: z.number().nullable(),
  resets_at: z.string().nullable(),
})

/**
 * SDK が返す形のうち画面が要る鍵だけを見るスキーマ。
 * `behaviors` は `skipBehaviors: true` を渡すので運ばれてこない前提で、そもそも読まない。
 */
const sdkPlanUsageSchema = z.object({
  rate_limits_available: z.boolean(),
  rate_limits: z
    .object({
      five_hour: rateLimitWindowSchema,
      seven_day: rateLimitWindowSchema,
      model_scoped: lenientList,
    })
    .nullable(),
})

/**
 * プラン使用量を SDK に問い合わせる。取れなかった回・読めない形は「取れない」を返すだけで、例外は外へ出さない。
 *
 * 使用量メーターの読みでは `skipBehaviors: true` を必ず渡す。
 * 渡さないと Claude Code が手元の transcript を7日ぶん走査して `behaviors` を作る。
 * プラン使用量を読むだけの都合で、会話の中身に触る処理を tsukumo の側から起こさない（`docs/coding-standards.md`「会話内容の扱い」）。
 */
export async function readPlanUsage(
  session: PlanUsageSource,
  onFailure: (place: UsageFailurePlace, error: unknown) => void,
): Promise<PlanUsageReport> {
  let raw: unknown = undefined
  try {
    raw = await session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
      skipBehaviors: true,
    })
  } catch (error) {
    onFailure("plan-usage-threw", error)
    return UNAVAILABLE_PLAN_USAGE
  }
  const report = toPlanUsage(raw)
  if (report.kind === "unavailable") {
    onFailure("plan-usage-unreadable", undefined)
  }
  return report
}

/**
 * 見直しの問い合わせの中で、Claude Code の診断（手元の transcript の走査）の1窓を読む。
 * `skipBehaviors` を渡さない唯一の読みで、見直し1回につき多くて1回だけ呼ぶ。
 * 取れない・読めない形・窓が無い・例外は「取れない」。
 */
export async function readUsageDiagnosis(
  session: PlanUsageSource,
  window: UsageDiagnosisWindow,
): Promise<UsageDiagnosisReading> {
  try {
    const raw = await session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({})
    return toUsageDiagnosis(raw, window)
  } catch {
    // 診断は付加の情報なので、取れなければ付けないだけにする
    return UNAVAILABLE_USAGE_DIAGNOSIS
  }
}

function toUsageDiagnosis(value: unknown, window: UsageDiagnosisWindow): UsageDiagnosisReading {
  const outer = sdkDiagnosisSchema.safeParse(value)
  if (!outer.success) {
    return UNAVAILABLE_USAGE_DIAGNOSIS
  }
  const parsed = sdkDiagnosisWindowSchema.safeParse(outer.data.behaviors[window])
  if (!parsed.success) {
    return UNAVAILABLE_USAGE_DIAGNOSIS
  }
  const data = parsed.data
  const attributionLists = [
    ["agent", data.agents],
    ["skill", data.skills],
    ["plugin", data.plugins],
    ["mcp_server", data.mcp_servers],
  ] as const satisfies readonly (readonly [UsageAttributionKind, readonly unknown[]])[]
  const attributions = attributionLists.flatMap(([kind, list]) =>
    pickAll(list, attributionSchema)
      .filter((entry) => entry.pct >= 1)
      .toSorted((a, b) => b.pct - a.pct)
      .slice(0, DIAGNOSIS_ATTRIBUTION_LIMIT)
      .map((entry) => ({ kind, name: entry.name.slice(0, DIAGNOSIS_NAME_LIMIT), pct: entry.pct })),
  )
  return {
    kind: "ready",
    diagnosis: {
      window,
      requestCount: data.request_count,
      sessionCount: data.session_count,
      factors: pickAll(data.behaviors, factorSchema),
      recommendations: pickAll(data.recommendations, recommendationSchema),
      attributions,
    },
  }
}

/** 形の合う件だけを残す（知らない鍵の件は全体を落とさずその件だけ捨てる）。 */
function pickAll<T>(items: readonly unknown[], schema: z.ZodType<T>): readonly T[] {
  return items.flatMap((item) => {
    const parsed = schema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  })
}

/**
 * SDK が返した形を tsukumo の形に写す（SDK の語彙を外へ出さない）。読めない形のときは「取れない」。
 * `rate_limits_available` が `false`（API キーなど）のときは「該当しない」。
 * 再読み込みしても変わらないので、取れないとは別の状態にする。
 */
function toPlanUsage(value: unknown): PlanUsageReport {
  const parsed = sdkPlanUsageSchema.safeParse(value)
  if (!parsed.success) {
    return UNAVAILABLE_PLAN_USAGE
  }

  const { rate_limits_available: available, rate_limits: rateLimits } = parsed.data
  if (!available || rateLimits === null) {
    return NOT_APPLICABLE_PLAN_USAGE
  }

  return {
    kind: "ready",
    usage: {
      fiveHour: toWindow(rateLimits.five_hour),
      sevenDay: toWindow(rateLimits.seven_day),
      modelWindows: pickAll(rateLimits.model_scoped, modelScopedWindowSchema).map((window) => ({
        name: window.display_name.slice(0, DIAGNOSIS_NAME_LIMIT),
        ...toWindow(window),
      })),
    },
  }
}

/** 1つの枠を写す。`null` / 無い / 読めない戻る時刻は `undefined`（外の世界の「無い」をそのまま写す）。 */
function toWindow(
  window?: { readonly utilization: number | null; readonly resets_at: string | null } | null,
): PlanUsageWindow {
  if (window === null || window === undefined) {
    return { utilization: undefined, resetsAt: undefined }
  }
  return {
    utilization: window.utilization ?? undefined,
    resetsAt: window.resets_at === null ? undefined : parseIsoInstant(window.resets_at),
  }
}

/** ISO 8601 の戻る時刻をエポックミリ秒に直す。読めない綴りは `undefined`。 */
function parseIsoInstant(iso: string): number | undefined {
  try {
    return Temporal.Instant.from(iso).epochMilliseconds
  } catch {
    // 時刻として読めない綴りは戻り時刻なしとして扱う
    return undefined
  }
}
