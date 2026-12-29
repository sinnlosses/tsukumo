// `components` から、規約の検査が読む節・図・振り返りの内容部品を取り出す。
// 内容部品は `a2uiLeafIds` と同じ平らな並びで、配置の部品（Row・Column・Card・Tabs）の中の内容部品も外側の節へ並び順に入る。

import { omit } from "remeda"

import {
  type A2uiReportComponent,
  FIGURE_COMPONENTS,
  LEAF_COMPONENT_KINDS,
  type LeadFigureKind,
  PLACED_FIGURE_KINDS,
  type RecordedReportFigure,
} from "./a2ui-report-catalog.ts"
import {
  A2UI_ROOT_ID,
  a2uiLeafIds,
  a2uiLeafKind,
  a2uiOutlineSections,
  a2uiPartsById,
} from "./a2ui-report-outline.ts"
import { LEAF_COMPONENTS } from "./leaf-component-table.ts"
import { isDecidedOption } from "./report-block-comparison.ts"
import { parseLeafComponents, type LeafComponent } from "./report-block.ts"
import type { ReportTimeline } from "./timeline-block.ts"

export type ReportOutlineLeaf = Extract<
  A2uiReportComponent,
  { readonly component: keyof typeof LEAF_COMPONENT_KINDS }
>

/**
 * `section` は見出しつきの `Section`、`loose` は見出しの無いセクション（`Section` でない根の子）。
 * `componentId` は節になった根の子の部品の ID。
 */
export type ReportOutlineSection =
  | {
      readonly kind: "section"
      readonly componentId: string
      readonly heading: string
      readonly leaves: readonly ReportOutlineLeaf[]
    }
  | {
      readonly kind: "loose"
      readonly componentId: string
      readonly leaves: readonly ReportOutlineLeaf[]
    }

export type ReportOutline = {
  readonly sections: readonly ReportOutlineSection[]
  /** `Report.figure` の内容部品。無ければ空、あれば 1 つ。 */
  readonly figure: readonly ReportOutlineLeaf[]
  readonly retrospective: readonly ReportOutlineLeaf[]
}

const EMPTY_OUTLINE = {
  sections: [],
  figure: [],
  retrospective: [],
} as const satisfies ReportOutline

export function reportOutline(components: readonly A2uiReportComponent[]): ReportOutline {
  const byId = a2uiPartsById(components)
  const root = byId.get(A2UI_ROOT_ID)
  if (root?.component !== "Report") {
    return EMPTY_OUTLINE
  }
  const leavesOf = (ids: readonly string[]): readonly ReportOutlineLeaf[] =>
    a2uiLeafIds(ids, byId).flatMap((id) => {
      const part = byId.get(id)
      return part !== undefined && isLeafPart(part) ? [part] : []
    })
  return {
    sections: a2uiOutlineSections(root, byId).map((section) =>
      section.kind === "section"
        ? {
            kind: "section",
            componentId: section.componentId,
            heading: section.heading,
            leaves: leavesOf(section.leafIds),
          }
        : { kind: "loose", componentId: section.componentId, leaves: leavesOf(section.leafIds) },
    ),
    figure: leavesOf(root.figure === undefined ? [] : [root.figure]),
    retrospective: leavesOf(root.retrospective?.blocks ?? []),
  }
}

export function outlineLeafBlock(leaf: ReportOutlineLeaf): LeafComponent | undefined {
  return parseLeafComponents([
    { kind: LEAF_COMPONENT_KINDS[leaf.component], ...omit(leaf, ["id", "component"]) },
  ])[0]
}

/** `Compare` の側。ほかの内容部品は空。 */
export function comparisonSidesOf(
  leaf: ReportOutlineLeaf,
): Extract<ReportOutlineLeaf, { readonly component: "Compare" }>["sides"] {
  return leaf.component === "Compare" ? leaf.sides : []
}

/** 描くと図になる内容部品か。前後を並べる `Compare` も図に数える。 */
export function isDiagramLeaf(leaf: ReportOutlineLeaf): boolean {
  return (
    LEAF_COMPONENTS[leaf.component].diagram === true ||
    (leaf.component === "Compare" && leaf.relation === "before-after")
  )
}

/** 内容部品の塊の `kind`。 */
export function outlineLeafKind(
  leaf: ReportOutlineLeaf,
): (typeof LEAF_COMPONENT_KINDS)[keyof typeof LEAF_COMPONENT_KINDS] {
  return LEAF_COMPONENT_KINDS[leaf.component]
}

export function sectionLeaves(outline: ReportOutline): readonly ReportOutlineLeaf[] {
  return outline.sections.flatMap((section) => section.leaves)
}

/** 画面に描く内容部品の並び（図 → 本文の節 → 振り返り）。 */
export function drawnLeaves(outline: ReportOutline): readonly ReportOutlineLeaf[] {
  return [...outline.figure, ...sectionLeaves(outline), ...outline.retrospective]
}

/** `Report.retrospective` の要約と登録したドラフト（内容部品の `blocks` は含めない）。欄が無ければ空。 */
export function reportRetrospectiveHeadOf(components: readonly A2uiReportComponent[]): {
  readonly summary: string
  readonly drafts: readonly string[]
} {
  const root = a2uiPartsById(components).get(A2UI_ROOT_ID)
  return root?.component === "Report" && root.retrospective !== undefined
    ? { summary: root.retrospective.summary, drafts: root.retrospective.drafts }
    : { summary: "", drafts: [] }
}

/** 内容部品のうち `Timeline` を、`ReportTimeline` の形（`kind` つき）にして並び順に返す。 */
export function timelinesOfLeaves(leaves: readonly ReportOutlineLeaf[]): readonly ReportTimeline[] {
  return leaves.flatMap((leaf): readonly ReportTimeline[] =>
    leaf.component === "Timeline" ? [{ kind: "timeline", ...leaf }] : [],
  )
}

/**
 * 主役の欄の申告。主役の部品があればその種類（選択肢の比較は採否の印の有無も）、無ければ `figureNone` の理由つきの `none`、
 * どちらも無ければ `unrecorded`。
 * スライドで組んだ本文は1枚目の `visual` が主役で、図の部品か `heat` つきの表でなければ（`heat` の無い表・配置の部品・無し）`unrecorded`。
 */
export function reportFigureOf(
  components: readonly A2uiReportComponent[],
): ReportFigureDeclaration {
  const byId = a2uiPartsById(components)
  const root = byId.get(A2UI_ROOT_ID)
  if (root?.component !== "Report") {
    return UNRECORDED_FIGURE
  }
  const [firstChildId] = root.children
  const firstChild = firstChildId === undefined ? undefined : byId.get(firstChildId)
  if (firstChild?.component === "Slide") {
    const visual = firstChild.visual === undefined ? undefined : byId.get(firstChild.visual)
    if (visual?.component === "Table" && visual.heat !== undefined) {
      return { kind: "table" }
    }
    return visual !== undefined &&
      FIGURE_COMPONENTS.includes(visual.component) &&
      isLeafPart(visual)
      ? figureOfLeaf(visual)
      : UNRECORDED_FIGURE
  }
  const [leaf] = reportOutline(components).figure
  if (leaf !== undefined) {
    return figureOfLeaf(leaf)
  }
  return root.figureNone === undefined
    ? UNRECORDED_FIGURE
    : { kind: "none", reason: root.figureNone }
}

/** 種類だけで申告する主役の部品の `kind`。 */
type KindOnlyFigureKind = Exclude<LeadFigureKind, "optionCompare">

/** `decided` は、採用か不採用の印を持つ案があるか。 */
export type ReportFigureDeclaration =
  | { readonly kind: KindOnlyFigureKind }
  | { readonly kind: "optionCompare"; readonly decided: boolean }
  | Extract<RecordedReportFigure, { readonly kind: "none" }>

const KIND_ONLY_FIGURE_KINDS: ReadonlySet<string> = new Set(
  PLACED_FIGURE_KINDS.filter((kind) => kind !== "optionCompare"),
)

function isKindOnlyFigureKind(kind: string): kind is KindOnlyFigureKind {
  return KIND_ONLY_FIGURE_KINDS.has(kind)
}

/** `Report.figure` に置けない部品は、構造の検査が先に差し戻すのでここへは来ない。 */
function figureOfLeaf(leaf: ReportOutlineLeaf): ReportFigureDeclaration {
  if (leaf.component === "OptionCompare") {
    return { kind: "optionCompare", decided: leaf.options.some(isDecidedOption) }
  }
  const kind = outlineLeafKind(leaf)
  return isKindOnlyFigureKind(kind) ? { kind } : UNRECORDED_FIGURE
}

const UNRECORDED_FIGURE = {
  kind: "none",
  reason: "unrecorded",
} as const satisfies ReportFigureDeclaration

function isLeafPart(part: A2uiReportComponent): part is ReportOutlineLeaf {
  return a2uiLeafKind(part) !== undefined
}
