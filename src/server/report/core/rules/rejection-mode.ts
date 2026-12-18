// `report` の差し戻しの条の名前と、条ごとの段（差し戻すか、数えるだけか）。

import type { ProcedureRejection } from "./procedure-rejection.ts"
import type { ReportViolation } from "./report-violation.ts"

export type ReportRejectionReason = ProcedureRejection | ReportViolation["kind"]

/**
 * 条の段。`count` は当てはまっても差し戻さず、通した呼び出しの記録に名前を残す。
 * 描く側で直せる条は、通すときに補正してから描く（`repairedReport`）。`reject` は差し戻す。
 */
export type ReportRejectionMode = "count" | "reject"

export type ReportRejectionModes = Readonly<Record<ReportRejectionReason, ReportRejectionMode>>

/**
 * 理由ごとの段。新しい理由は `count` で入れ、`reject` へ上げるときは記録の数と日付を `docs/history/decision.md` に1行書く。
 * 各理由に根拠の行があることは文書の検査が見る。
 */
export const REPORT_REJECTION_MODES = {
  resend: "reject",
  "nothing-new": "reject",
  "unanswered-work-plan": "reject",
  "missing-work-plan-closing": "reject",
  "unfinished-phases": "count",
  "finished-but-stopped": "reject",
  "lane-running": "reject",
  "finished-with-stopped-lane": "reject",
  "finished-with-ng": "reject",
  "background-running": "reject",
  "unrun-check-command": "count",
  "missing-session-remaining": "count",
  "missing-waiting-line": "count",
  "memo-without-owner": "count",
  "favor-options-without-favor": "count",
  "long-conclusion": "reject",
  "unknown-mermaid": "reject",
  "too-many-notes": "reject",
  "crowded-notes": "count",
  "nested-fold": "reject",
  "unordered-options": "count",
  "ragged-table": "reject",
  "long-table": "count",
  "many-emphasis-rows": "count",
  "emphasis-column-range": "reject",
  "best-column-range": "reject",
  "heat-range": "reject",
  "row-depth": "reject",
  "sentence-table": "count",
  "long-list": "count",
  "bad-cards": "reject",
  "long-code": "reject",
  "ragged-chart": "reject",
  "chart-grid-shape": "reject",
  "unknown-emphasis": "reject",
  "chart-annotation-range": "count",
  "chart-tone-range": "count",
  "short-series": "reject",
  "untitled-section": "count",
  "markdown-notation": "reject",
  "broken-svg": "reject",
  "unlegended-svg-tone": "reject",
  "unlegended-graph-tone": "reject",
  "broken-graph": "reject",
  "mermaid-graph-notation": "count",
  "broken-timeline": "reject",
  "code-mismatch": "reject",
  "code-marks-range": "reject",
  "region-range": "count",
  "long-first-sentence": "count",
  "bad-heading": "count",
  "unobserved-without-how": "reject",
  "omitted-not-done": "count",
  "not-done-repeats-halt-step": "count",
  "arrow-in-prose": "count",
  "label-in-item": "count",
  "labeled-ordered": "count",
  "non-japanese": "reject",
  "plain-word": "reject",
  "figure-contradiction": "count",
  "figure-number-mismatch": "count",
  "figure-escape": "reject",
  "plot-forbidden-form": "count",
  "plot-form-override": "count",
  "broken-inline-mark": "count",
  "field-name-in-speech": "reject",
  "foreign-kanji": "reject",
  "plot-title-without-number": "count",
  "template-miss": "count",
  "unknown-cite": "reject",
  "uncited-source": "count",
  "duplicate-source-id": "reject",
  "duplicate-source-url": "reject",
  "misplaced-cite": "count",
  "absent-term": "count",
  "duplicate-term": "reject",
} as const satisfies Record<ReportRejectionReason, ReportRejectionMode>
