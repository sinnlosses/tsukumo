// レポートでシステムが付ける状態の語。表・対応表・注記・時間の図の凡例が同じ語を読む。

import type { REPORT_MATRIX_STATUSES } from "../../../shared/report/report-block-comparison.ts"

export const REPORT_STATUS_WORDS = {
  ok: "正常",
  warn: "注意",
  ng: "異常",
  na: "該当なし",
} as const satisfies Record<(typeof REPORT_MATRIX_STATUSES)[number], string>
