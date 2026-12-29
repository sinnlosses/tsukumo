// `graph` の塊を、カードの連鎖・折り返しの図・mermaid のどれで描くかを決める。

import type { ReportGraph } from "../../../../shared/report/report-block-diagram.ts"
import { type CardChainItem, cardChainOf } from "./card-chain.ts"
import type { GraphFoldFigure } from "./graph-fold-figure.ts"
import { graphFoldFigure } from "./graph-fold.ts"
import { graphSource } from "./graph-mermaid-source.ts"

export type GraphDrawing =
  | { readonly kind: "chain"; readonly chain: readonly CardChainItem[] }
  | { readonly kind: "fold"; readonly figure: GraphFoldFigure }
  | { readonly kind: "mermaid"; readonly source: string }

/** 5 ノード以下の一本道はカードの連鎖、折り返して置ける図は折り返し、それ以外は mermaid。 */
export function graphDrawingOf(block: ReportGraph): GraphDrawing {
  const chain = cardChainOf(block.source)
  if (chain !== undefined) {
    return { kind: "chain", chain }
  }
  const figure = graphFoldFigure(block.source)
  if (figure !== undefined) {
    return { kind: "fold", figure }
  }
  return { kind: "mermaid", source: graphSource(block) }
}

/** 前後の部品の側の箱の中で図に使える幅（1440x900 の実測から少し引いた値）。 */
const COMPARE_SIDE_FIT_WIDTH = 660

export type CompareGraphDrawings = {
  readonly before?: GraphDrawing
  readonly after?: GraphDrawing
}

/**
 * 前後の部品の `graph` の側の描き方。引数は `graph` でない側を省く。
 * 前後で、どちらかの主経路が長く両側とも帯に置けるときだけ両側を帯にし、それ以外は両側とも mermaid にする(描き方を混ぜない)。
 */
export function compareGraphDrawingsOf(
  relation: "versus" | "before-after",
  before?: ReportGraph,
  after?: ReportGraph,
): CompareGraphDrawings {
  const folded = relation === "before-after" ? foldedPairOf(before, after) : undefined
  return (
    folded ?? {
      ...(before !== undefined && { before: mermaidDrawingOf(before) }),
      ...(after !== undefined && { after: mermaidDrawingOf(after) }),
    }
  )
}

function foldedPairOf(
  before?: ReportGraph,
  after?: ReportGraph,
): Required<CompareGraphDrawings> | undefined {
  if (
    before === undefined ||
    after === undefined ||
    (graphFoldFigure(before.source) === undefined && graphFoldFigure(after.source) === undefined)
  ) {
    return undefined
  }
  // 片側が帯に回るなら、もう片側は段が少なくても帯にする。
  const beforeFigure = graphFoldFigure(before.source, 1, COMPARE_SIDE_FIT_WIDTH)
  const afterFigure = graphFoldFigure(after.source, 1, COMPARE_SIDE_FIT_WIDTH)
  return beforeFigure === undefined || afterFigure === undefined
    ? undefined
    : {
        before: { kind: "fold", figure: beforeFigure },
        after: { kind: "fold", figure: afterFigure },
      }
}

function mermaidDrawingOf(block: ReportGraph): GraphDrawing {
  return { kind: "mermaid", source: graphSource(block) }
}
