import { describe, expect, it } from "vitest"

import type { UsageDiagnosis } from "../../../../../src/server/session-driver/core/usage-diagnosis.ts"
import { usageDiagnosisLines } from "../../../../../src/server/usage/core/review/usage-diagnosis-line-list.ts"

const DIAGNOSIS = {
  window: "week",
  requestCount: 12345,
  sessionCount: 67,
  factors: [{ key: "always_on_context", pct: 34.4, count: 8765 }],
  recommendations: [{ key: "always_on_context", pct: 34 }],
  attributions: [
    { kind: "agent", name: "example-agent", pct: 21 },
    { kind: "mcp_server", name: "example-server", pct: 12 },
  ],
} as const satisfies UsageDiagnosis

describe("usageDiagnosisLines", () => {
  it("範囲の断り書きと数・鍵・割合・名前を1行ずつ並べる", () => {
    expect(usageDiagnosisLines(DIAGNOSIS)).toEqual([
      "Claude Code の診断（この機械の全プロジェクト・直近 7 日・概算。割合は Claude Code の重み付きで、重なりがある）:",
      "- 要求 12,345 件 / セッション 67 件",
      "- 要因 always_on_context: 34%（8,765 件）",
      "- 推奨 always_on_context: 34%",
      "- エージェント example-agent: 21%",
      "- MCP サーバ example-server: 12%",
    ])
  })

  it("窓が day のときは直近 24 時間と断る", () => {
    expect(usageDiagnosisLines({ ...DIAGNOSIS, window: "day" })[0]).toContain("直近 24 時間")
  })

  it("要因・推奨・帰属が空でも要求とセッションの行は出る", () => {
    const lines = usageDiagnosisLines({
      ...DIAGNOSIS,
      factors: [],
      recommendations: [],
      attributions: [],
    })

    expect(lines).toHaveLength(2)
  })
})
