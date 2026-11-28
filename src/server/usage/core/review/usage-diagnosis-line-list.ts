// Claude Code の診断を、`usage_review_stage` の戻り値に足す行へ並べる。
// 並べるのは数・決まった語・名前だけで、推奨の文は持たない（型に無い）。

import type {
  UsageAttributionKind,
  UsageDiagnosis,
  UsageDiagnosisWindow,
} from "../../../session-driver/core/usage-diagnosis.ts"

const WINDOW_LABELS = {
  day: "直近 24 時間",
  week: "直近 7 日",
} as const satisfies Record<UsageDiagnosisWindow, string>

const ATTRIBUTION_LABELS = {
  agent: "エージェント",
  skill: "スキル",
  plugin: "プラグイン",
  mcp_server: "MCP サーバ",
} as const satisfies Record<UsageAttributionKind, string>

const COUNT_FORMAT = new Intl.NumberFormat("en-US")

/** 頭の1行は範囲の断り書き。この診断は tsukumo の記録ではなく Claude Code の重み付きの概算なので、読み手に先に伝える。 */
export function usageDiagnosisLines(diagnosis: UsageDiagnosis): readonly string[] {
  return [
    `Claude Code の診断（この機械の全プロジェクト・${WINDOW_LABELS[diagnosis.window]}・概算。割合は Claude Code の重み付きで、重なりがある）:`,
    `- 要求 ${count(diagnosis.requestCount)} 件 / セッション ${count(diagnosis.sessionCount)} 件`,
    ...diagnosis.factors.map(
      (factor) => `- 要因 ${factor.key}: ${percent(factor.pct)}（${count(factor.count)} 件）`,
    ),
    ...diagnosis.recommendations.map((entry) => `- 推奨 ${entry.key}: ${percent(entry.pct)}`),
    ...diagnosis.attributions.map(
      (entry) => `- ${ATTRIBUTION_LABELS[entry.kind]} ${entry.name}: ${percent(entry.pct)}`,
    ),
  ]
}

function count(value: number): string {
  return COUNT_FORMAT.format(value)
}

function percent(value: number): string {
  return `${Math.round(value)}%`
}
