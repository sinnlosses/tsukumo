// 項目の並び（`list`）の `flow` を横の列に並べるかを決める。

import type { LeafComponent } from "../../../../shared/report/report-block.ts"

type ListBlock = Extract<LeafComponent, { readonly kind: "list" }>

const FLOW_ROW_MAX_STEPS = 5
const FLOW_ROW_MAX_CHARS = 50

/** フェーズが少なく短く、出どころも分岐も無い `flow` は横の箱の列（`flow-row`）に並べる。 */
export function flowFitsRow(items: ListBlock["items"]): boolean {
  return (
    items.length <= FLOW_ROW_MAX_STEPS &&
    items.every(
      (item) =>
        !hasFlowDetail(item) && item.label.trim().length + item.text.length <= FLOW_ROW_MAX_CHARS,
    )
  )
}

function hasFlowDetail(item: ListBlock["items"][number]): boolean {
  return item.source.trim() !== "" || item.branch.trim() !== ""
}
