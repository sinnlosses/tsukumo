// Claude Code が手元の transcript を走査して作る利用状況の診断のうち、tsukumo が受け取る欄だけを写した形。
// 数・決まった語・名前だけを持ち、推奨の文（題・補足・直し方）の欄は作らない。画面へは運ばない。

export type UsageDiagnosisWindow = "day" | "week"

export const USAGE_FACTOR_KEYS = [
  "cache_miss",
  "long_context",
  "subagent_heavy",
  "high_parallel",
  "cron",
  "max_effort",
  "workflow",
  "always_on_context",
  "large_tool_results",
] as const

export type UsageFactorKey = (typeof USAGE_FACTOR_KEYS)[number]

export const USAGE_ATTRIBUTION_KINDS = ["agent", "skill", "plugin", "mcp_server"] as const

export type UsageAttributionKind = (typeof USAGE_ATTRIBUTION_KINDS)[number]

/** 診断が取れた回か、取れなかった回（時間切れ・読めない形・`behaviors` が無い）か。 */
export type UsageDiagnosisReading =
  | { readonly kind: "ready"; readonly diagnosis: UsageDiagnosis }
  | { readonly kind: "unavailable" }

export const UNAVAILABLE_USAGE_DIAGNOSIS = {
  kind: "unavailable",
} as const satisfies UsageDiagnosisReading

/** 見直しの期間（日数）に合う窓で、診断を1回読む口。見直し1回のあいだ同じ結果を返す。 */
export type ReadUsageDiagnosis = (days: number) => Promise<UsageDiagnosisReading>

export type UsageDiagnosis = {
  readonly window: UsageDiagnosisWindow
  readonly requestCount: number
  readonly sessionCount: number
  readonly factors: readonly {
    readonly key: UsageFactorKey
    readonly pct: number
    readonly count: number
  }[]
  readonly recommendations: readonly {
    readonly key: UsageFactorKey | UsageAttributionKind
    readonly pct: number
  }[]
  readonly attributions: readonly {
    readonly kind: UsageAttributionKind
    readonly name: string
    readonly pct: number
  }[]
}
