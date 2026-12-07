// 質問の添え書きが運ぶ図の部品を、報告と同じ内容部品で並べて描く。

import { Fragment, type ReactElement } from "react"
import { omit, zip } from "remeda"

import {
  type A2uiReportComponent,
  a2uiReportComponentSchema,
  type LeafComponentKinds,
} from "../../../shared/report/a2ui-report-catalog.ts"
import type { FigureBlock } from "../../../shared/report/report-block.ts"
import type { ReportImageSource } from "../../../shared/report/report-image-markdown.ts"
import { reportLeafLayoutOf } from "../../../shared/report/report-leaf-value.ts"
import { directLeafElement } from "./leaf/direct-leaf-view.tsx"

type LeafComponentOf<K extends string> = {
  [C in keyof LeafComponentKinds]: LeafComponentKinds[C] extends K ? C : never
}[keyof LeafComponentKinds]

const FIGURE_LEAF_COMPONENTS = {
  list: "ItemList",
  table: "Table",
  compare: "Compare",
  mermaid: "Mermaid",
  graph: "Graph",
  code: "Code",
  image: "Picture",
} as const satisfies { readonly [K in FigureBlock["kind"]]: LeafComponentOf<K> }

/** 図表番号は描けない図も数えてから振るので、読み直しに失敗した図を除いても番号はずれない。 */
export function FigureLeaves(props: {
  readonly blocks: readonly FigureBlock[]
  readonly imageSource: ReportImageSource
}): ReactElement {
  const values = reportLeafLayoutOf([{ heading: "", blocks: props.blocks }]).values[0] ?? []
  return (
    <>
      {zip(props.blocks, values).map(([block, value], index) => {
        const part = figurePartOf(block, index)
        return (
          part !== undefined && (
            <Fragment key={part.id}>
              {directLeafElement({ part, value, imageSource: props.imageSource })}
            </Fragment>
          )
        )
      })}
    </>
  )
}

/** 図の部品は readonly の配列を持ち部品の型へ代入できないので、カタログの schema で読み直す。 */
function figurePartOf(block: FigureBlock, index: number): A2uiReportComponent | undefined {
  const parsed = a2uiReportComponentSchema.safeParse({
    id: `figure-${String(index)}`,
    component: FIGURE_LEAF_COMPONENTS[block.kind],
    ...omit(block, ["kind"]),
  })
  return parsed.success ? parsed.data : undefined
}
