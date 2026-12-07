// `Mermaid`（時間の順・状態の図）を Markdown に戻さず直接描く。

import type { ReactElement } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { withSequenceAutonumber } from "../domain/sequence-autonumber.ts"
import { MermaidFigure } from "../markdown.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

export function MermaidLeaf(props: {
  readonly part: A2uiReportPart<"Mermaid">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <MermaidFigure source={withSequenceAutonumber(part.source)} />
    </FoldedLeafFrame>
  )
}
