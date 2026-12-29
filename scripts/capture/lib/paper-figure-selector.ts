// 紙面の物差しが図に数える要素の選択子。子の class（`report-timeline-axis_` など）には当てず、根だけに当てる。

import type { NON_DIAGRAM_PLACED_KINDS } from "../../../src/shared/report/a2ui-report-catalog.ts"

/** 主役の欄に置く部品の、根の CSS Modules の local 名。build 後の class は `_<local>_<hash>_<行>`。 */
const LEAD_PART_ROOT_CLASSES = {
  optionCompare: "option-compare",
  decisions: "decisions",
  shots: "shots",
  samples: "samples",
  causeChain: "cause-chain",
  claims: "report-claims",
  haltPoint: "halt-point",
  procedure: "procedure",
  taskGraph: "task-graph",
  reviewFindings: "review-findings",
} as const satisfies Record<(typeof NON_DIAGRAM_PLACED_KINDS)[number], string>

export const FIGURE_SELECTOR = [
  "pre.mermaid-figure",
  ".chart-block",
  '[class*="report-svg-figure_"]',
  '[class*="report-image-zoom_"]',
  '[class*="report-image-missing_"]',
  '[class*="report-timeline_"]',
  '[class*="report-card-chain_"]',
  ...Object.values(LEAD_PART_ROOT_CLASSES).map((local) => `[class*="_${local}_"]`),
].join(", ")
