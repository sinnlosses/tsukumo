// 面の部品を部品名で振り分け、内容部品を Markdown に戻さず直接描く。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { ReportImageSource } from "../../../domain/report/report-image-source.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { CauseChainLeaf } from "./cause-chain-leaf.tsx"
import { ChartGridLeaf } from "./chart-grid-leaf.tsx"
import { ChartLeaf } from "./chart-leaf.tsx"
import { ClaimsLeaf } from "./claims-leaf.tsx"
import { CodeLeaf } from "./code-leaf.tsx"
import { CompareLeaf } from "./compare-leaf.tsx"
import { DecisionsLeaf } from "./decisions-leaf.tsx"
import { DescriptionListLeaf } from "./description-list-leaf.tsx"
import { GraphLeaf } from "./graph-leaf.tsx"
import { HaltPointLeaf } from "./halt-point-leaf.tsx"
import { ItemListLeaf } from "./item-list-leaf.tsx"
import { MatrixLeaf } from "./matrix-leaf.tsx"
import { MermaidLeaf } from "./mermaid-leaf.tsx"
import { NoteLeaf } from "./note-leaf.tsx"
import { OptionCompareLeaf } from "./option-compare-leaf.tsx"
import { OptionsLeaf } from "./options-leaf.tsx"
import { ParagraphLeaf } from "./paragraph-leaf.tsx"
import { PictureLeaf } from "./picture-leaf.tsx"
import { PlotLeaf } from "./plot-leaf.tsx"
import { ProcedureLeaf } from "./procedure-leaf.tsx"
import { QuoteLeaf } from "./quote-leaf.tsx"
import { ReviewFindingsLeaf } from "./review-findings-leaf.tsx"
import { SamplesLeaf } from "./samples-leaf.tsx"
import { ShotsLeaf } from "./shots-leaf.tsx"
import { StatsLeaf } from "./stats-leaf.tsx"
import { SvgLeaf } from "./svg-leaf.tsx"
import { TableLeaf } from "./table-leaf.tsx"
import { TaskGraphLeaf } from "./task-graph-leaf.tsx"
import { TimelineLeaf } from "./timeline-leaf.tsx"
import { TraceLeaf } from "./trace-leaf.tsx"

/**
 * 内容部品1つを直接描く要素。整形で落ちた内容部品（値が無い）は何も描かない。
 * 直接描かない部品名なら undefined（内容部品の Markdown を欄の描画に通すなど、ほかの描き方に任せる）。
 */
export function directLeafElement(props: {
  readonly part: A2uiReportComponent
  readonly value?: LeafValue
  readonly imageSource: ReportImageSource
}): ReactElement | undefined {
  const { part, value, imageSource } = props
  if (value === undefined) {
    return <></>
  }
  switch (part.component) {
    case "Paragraph":
      return <ParagraphLeaf part={part} value={value} />
    case "ItemList":
      return <ItemListLeaf part={part} value={value} />
    case "Claims":
      return <ClaimsLeaf part={part} value={value} />
    case "Quote":
      return <QuoteLeaf part={part} value={value} />
    case "DescriptionList":
      return <DescriptionListLeaf part={part} value={value} />
    case "Trace":
      return <TraceLeaf part={part} value={value} />
    case "Note":
      return <NoteLeaf part={part} value={value} />
    case "Options":
      return <OptionsLeaf part={part} value={value} />
    case "OptionCompare":
      return <OptionCompareLeaf part={part} value={value} imageSource={imageSource} />
    case "Decisions":
      return <DecisionsLeaf part={part} value={value} />
    case "CauseChain":
      return <CauseChainLeaf part={part} value={value} />
    case "HaltPoint":
      return <HaltPointLeaf part={part} value={value} />
    case "Procedure":
      return <ProcedureLeaf part={part} value={value} />
    case "ReviewFindings":
      return <ReviewFindingsLeaf part={part} value={value} />
    case "TaskGraph":
      return <TaskGraphLeaf part={part} value={value} />
    case "Table":
      return <TableLeaf part={part} value={value} />
    case "Matrix":
      return <MatrixLeaf part={part} value={value} />
    case "Compare":
      return <CompareLeaf part={part} value={value} imageSource={imageSource} />
    case "Stats":
      return <StatsLeaf part={part} value={value} />
    case "Svg":
      return <SvgLeaf part={part} value={value} />
    case "Timeline":
      return <TimelineLeaf part={part} value={value} />
    case "Graph":
      return <GraphLeaf part={part} value={value} />
    case "Picture":
      return <PictureLeaf part={part} value={value} imageSource={imageSource} />
    case "Shots":
      return <ShotsLeaf part={part} value={value} imageSource={imageSource} />
    case "Samples":
      return <SamplesLeaf part={part} value={value} />
    case "Mermaid":
      return <MermaidLeaf part={part} value={value} />
    case "Chart":
      return <ChartLeaf part={part} value={value} />
    case "ChartGrid":
      return <ChartGridLeaf part={part} value={value} />
    case "Plot":
      return <PlotLeaf part={part} value={value} />
    case "Code":
      return <CodeLeaf part={part} value={value} />
    case "Markdown":
    case "Report":
    case "Section":
    case "Slide":
    case "Grid":
    case "Row":
    case "Column":
    case "Card":
    case "Divider":
    case "ChoicePicker":
    case "Tabs":
      return undefined
    default:
      return part satisfies never
  }
}
