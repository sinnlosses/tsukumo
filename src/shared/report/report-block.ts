// `report` の内容部品の合併と、その検証。

import { z } from "zod"

import { LEAF_COMPONENTS } from "./leaf-component-table.ts"
import { pointsCompareBlockSchema, tableBlockSchema } from "./report-block-comparison.ts"
import { graphBlockSchema, imageBlockSchema, mermaidBlockSchema } from "./report-block-diagram.ts"
import type { DeepReadonly } from "./report-block-field.ts"
import { codeBlockSchema, filesBlockSchema, listBlockSchema } from "./report-block-prose.ts"

const [firstWriterBlock, ...restWriterBlocks] = Object.values(LEAF_COMPONENTS).map((row) =>
  row.definitionId === undefined ? row.blockSchema : row.blockSchema.meta({ id: row.definitionId }),
)
if (firstWriterBlock === undefined) {
  throw new Error("内容部品の表が空")
}

const writerBlockSchema = z.discriminatedUnion("kind", [firstWriterBlock, ...restWriterBlocks])

// 読み戻し用。書き手には渡さない `files` の部品（旧い記録に残る）も通す
const leafComponentSchema = z.discriminatedUnion("kind", [
  filesBlockSchema,
  firstWriterBlock,
  ...restWriterBlocks,
])

export type LeafComponent = DeepReadonly<z.infer<typeof leafComponentSchema>>

// `retrospective.blocks` の要素になる、書き手向けの部品の合併
export const namedWriterBlockSchema = writerBlockSchema.meta({ id: "LeafComponent" })

/** 画面に描く節。見出し（空なら描かない）と内容部品の並び。 */
export type ReportSection = {
  readonly heading: string
  readonly blocks: readonly LeafComponent[]
}

/** 部品の配列を1つずつ検証し、崩れた部品と知らない種類の部品は落とす。配列でない値は空。 */
export function parseLeafComponents(value: unknown): readonly LeafComponent[] {
  const candidates = z.array(z.unknown()).safeParse(value)
  return candidates.success
    ? candidates.data.flatMap((block) => {
        const parsedBlock = leafComponentSchema.safeParse(block)
        return parsedBlock.success ? [parsedBlock.data] : []
      })
    : []
}

/** レポートの外（質問の添え書き）で図として使える部品。 */
export const figureBlockSchema = z.discriminatedUnion("kind", [
  listBlockSchema,
  tableBlockSchema,
  pointsCompareBlockSchema,
  mermaidBlockSchema,
  graphBlockSchema,
  codeBlockSchema,
  imageBlockSchema,
])

export type FigureBlock = DeepReadonly<z.infer<typeof figureBlockSchema>>
