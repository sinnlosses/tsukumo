// 内容部品の表。書き手向けの塊の合併・カタログの部品・図表番号の種類・図の判定は、どれもこの表の行から組む。

import { omit } from "remeda"
import { z } from "zod"

import { addPlotDataIssues, plotBlockSchema } from "./figure-grammar.ts"
import { partCardNote } from "./part-card-note.ts"
import {
  addOptionCompareIssues,
  compareBlockSchema,
  decisionsBlockSchema,
  matrixBlockSchema,
  optionCompareBlockSchema,
  optionsBlockSchema,
  statsBlockSchema,
  tableBlockSchema,
} from "./report-block-comparison.ts"
import {
  addTaskGraphIssues,
  chartBlockSchema,
  chartGridBlockSchema,
  graphBlockSchema,
  imageBlockSchema,
  mermaidBlockSchema,
  samplesBlockSchema,
  shotsBlockSchema,
  svgBlockSchema,
  taskGraphBlockSchema,
} from "./report-block-diagram.ts"
import {
  causeChainBlockSchema,
  claimsBlockSchema,
  codeBlockSchema,
  descriptionListBlockSchema,
  haltPointBlockSchema,
  listBlockSchema,
  markdownBlockSchema,
  noteBlockSchema,
  procedureBlockSchema,
  quoteBlockSchema,
  reviewFindingsBlockSchema,
  textBlockSchema,
} from "./report-block-prose.ts"
import { timelineBlockSchema } from "./timeline-block.ts"
import { traceBlockSchema } from "./trace-block.ts"

/**
 * `caption` は題に振る番号の種類（`none` は振らない）。`diagram` は描くと図になる部品で、図の番号を振る行にだけ立てられる。
 * `definitionId` は `report` の入力 schema で塊に付ける定義の名前で、変えると入力 schema の文字列が変わる。
 */
type LeafTraits = (
  | { readonly caption: "none" | "table"; readonly diagram?: false }
  | { readonly caption: "figure"; readonly diagram: boolean }
) & { readonly definitionId?: string }

const PROSE = { caption: "none" } as const satisfies LeafTraits
const TABLE = { caption: "table" } as const satisfies LeafTraits
const NUMBERED_FIGURE = { caption: "figure", diagram: false } as const satisfies LeafTraits
const DIAGRAM = { caption: "figure", diagram: true } as const satisfies LeafTraits

/**
 * 内容部品の表。内容部品の名前はここにだけ並べ、`kind` と使いどころは各行の `blockSchema` から引く。
 * 行の並びが `report` の入力 schema の塊の合併の並びになる。
 */
export const LEAF_COMPONENTS = {
  Paragraph: leafComponent("Paragraph", textBlockSchema, PROSE),
  ItemList: leafComponent("ItemList", listBlockSchema, PROSE),
  Table: refinedLeafComponent("Table", tableBlockSchema, TABLE, (schema) =>
    schema.extend({
      sortable: partCardNote(
        z.boolean().optional(),
        "true で列の見出しを押して並べ替えられる。6 行以上は書かなくても付き、false で打ち消す",
      ),
      filterable: partCardNote(
        z.boolean().optional(),
        "true と filterColumn で、その列の値と件数のバッジ（2〜6 種類）が出て押すと絞れる",
      ),
      filterColumn: partCardNote(
        z.number().int().min(0).optional(),
        "絞り込みで見る列の位置（0 始まり）。省略すると全列でバッジは出ない",
      ),
    }),
  ),
  Matrix: leafComponent("Matrix", matrixBlockSchema, TABLE),
  Compare: leafComponent("Compare", compareBlockSchema, NUMBERED_FIGURE),
  Note: leafComponent("Note", noteBlockSchema, PROSE),
  // `title` を持たないので番号を振らない（振ると番号だけの題の行になる）
  Stats: leafComponent("Stats", statsBlockSchema, { ...PROSE, definitionId: "StatsBlock" }),
  Code: leafComponent("Code", codeBlockSchema, PROSE),
  Mermaid: leafComponent("Mermaid", mermaidBlockSchema, {
    ...DIAGRAM,
    definitionId: "MermaidBlock",
  }),
  Graph: leafComponent("Graph", graphBlockSchema, { ...DIAGRAM, definitionId: "GraphBlock" }),
  Chart: leafComponent("Chart", chartBlockSchema, { ...DIAGRAM, definitionId: "ChartBlock" }),
  ChartGrid: leafComponent("ChartGrid", chartGridBlockSchema, {
    ...DIAGRAM,
    definitionId: "ChartGridBlock",
  }),
  Svg: leafComponent("Svg", svgBlockSchema, { ...DIAGRAM, definitionId: "SvgBlock" }),
  Timeline: leafComponent("Timeline", timelineBlockSchema, {
    ...DIAGRAM,
    definitionId: "TimelineBlock",
  }),
  Options: leafComponent("Options", optionsBlockSchema, PROSE),
  // 部品の schema は塊ぜんたいに掛かる検査（superRefine）を写さないので、OptionCompare・TaskGraph・Plot の検査は仕上げで掛け直す
  OptionCompare: refinedLeafComponent("OptionCompare", optionCompareBlockSchema, TABLE, (schema) =>
    schema.superRefine(addOptionCompareIssues),
  ),
  Decisions: leafComponent("Decisions", decisionsBlockSchema, TABLE),
  CauseChain: leafComponent("CauseChain", causeChainBlockSchema, NUMBERED_FIGURE),
  HaltPoint: leafComponent("HaltPoint", haltPointBlockSchema, PROSE),
  Procedure: leafComponent("Procedure", procedureBlockSchema, PROSE),
  ReviewFindings: leafComponent("ReviewFindings", reviewFindingsBlockSchema, NUMBERED_FIGURE),
  TaskGraph: refinedLeafComponent("TaskGraph", taskGraphBlockSchema, DIAGRAM, (schema) =>
    schema.superRefine(addTaskGraphIssues),
  ),
  Claims: leafComponent("Claims", claimsBlockSchema, PROSE),
  Quote: leafComponent("Quote", quoteBlockSchema, PROSE),
  DescriptionList: leafComponent("DescriptionList", descriptionListBlockSchema, PROSE),
  Trace: leafComponent("Trace", traceBlockSchema, PROSE),
  Picture: leafComponent("Picture", imageBlockSchema, { ...DIAGRAM, definitionId: "ImageBlock" }),
  Shots: leafComponent("Shots", shotsBlockSchema, DIAGRAM),
  Samples: leafComponent("Samples", samplesBlockSchema, DIAGRAM),
  // 表に落ちた Plot は表の番号を取る。その分岐は captionKindOf が持つ
  Plot: refinedLeafComponent(
    "Plot",
    plotBlockSchema,
    { ...NUMBERED_FIGURE, definitionId: "PlotBlock" },
    (schema) => schema.superRefine(addPlotDataIssues),
  ),
  Markdown: leafComponent("Markdown", markdownBlockSchema, PROSE),
} as const

/** 塊の schema から `kind` を外し、部品名 `component` と `id` を足した内容部品の schema。 */
export function leafSchema<Name extends string, Shape extends LeafBlockShape>(
  component: Name,
  blockSchema: z.ZodObject<Shape>,
) {
  return z.object({
    id: z.string(),
    component: z.literal(component),
    ...omit(blockSchema.shape, ["kind"]),
  })
}

type LeafBlockShape = { readonly kind: z.ZodLiteral<string> }

function leafComponent<Name extends string, Shape extends LeafBlockShape>(
  component: Name,
  blockSchema: z.ZodObject<Shape>,
  traits: LeafTraits,
) {
  return refinedLeafComponent(component, blockSchema, traits, (schema) => schema)
}

/**
 * 内容部品の schema に、写し元の塊の schema（`blockSchema`）と表の属性を持たせる。
 * `.extend()`・`.superRefine()` が返す schema は付けた欄を持ち越さないので、欄は `finish` のあとに付ける。
 */
function refinedLeafComponent<
  Name extends string,
  Shape extends LeafBlockShape,
  Leaf extends z.ZodType,
>(
  component: Name,
  blockSchema: z.ZodObject<Shape>,
  traits: LeafTraits,
  finish: (schema: ReturnType<typeof leafSchema<Name, Shape>>) => Leaf,
) {
  return Object.assign(finish(leafSchema(component, blockSchema)), { blockSchema, ...traits })
}
