// ピルの上段の器と、見えない測定用の並びの幅を測り、出すタブと「ほか」の形を導くフック。
// 覚えるのは測った幅だけで、出すタブは描画のたびに今の `tabs` から導く。

import { type RefCallback, useState } from "react"
import { isDeepEqual } from "remeda"

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import { useResizeObservedRef } from "../../../../../../hooks/use-observed-ref.ts"
import { type LaneTab, type LaneTabFit, laneTabFitOf } from "../domain/lane-tab.ts"

type LaneTabWidths = {
  readonly tabs: readonly { readonly taskId: LaneTaskId; readonly width: number }[]
  readonly more: { readonly counts: number; readonly plain: number }
}

/** 測定用の並び（`rulerRef`）の子は、`tabs` の順のタブ、「ほか」の `counts` の形、`plain` の形の順に置く。 */
export function useLaneTabFit(
  tabs: readonly LaneTab[],
  gap: number,
): {
  readonly rowRef: RefCallback<HTMLElement>
  readonly rulerRef: RefCallback<HTMLElement>
  readonly fit: LaneTabFit
} {
  const [available, setAvailable] = useState(0)
  const [widths, setWidths] = useState<LaneTabWidths>({ tabs: [], more: { counts: 0, plain: 0 } })

  const rowRef = useResizeObservedRef<HTMLElement>(
    (row) => {
      setAvailable(row.clientWidth)
    },
    () => {},
  )
  // 同じ長さの ID で選択が入れ替わると並び全体の幅は変わらず、ResizeObserver は呼ばれない。
  // `tabs` を閉じ込めておくと、替わったときに ref が付け直されて測り直す。
  const rulerRef = useResizeObservedRef<HTMLElement>(
    (ruler) => {
      const measured: LaneTabWidths = {
        tabs: tabs.map((tab, index) => ({
          taskId: tab.taskId,
          width: boxWidthOf(ruler.children[index]),
        })),
        more: {
          counts: boxWidthOf(ruler.children[tabs.length]),
          plain: boxWidthOf(ruler.children[tabs.length + 1]),
        },
      }
      setWidths((previous) => (isDeepEqual(previous, measured) ? previous : measured))
    },
    () => {},
  )

  const measuredTabs = tabs.map((tab) => ({
    ...tab,
    width: widths.tabs.find((box) => box.taskId === tab.taskId)?.width ?? 0,
  }))
  const ready = measuredTabs.every((tab) => tab.width > 0)
  return {
    rowRef,
    rulerRef,
    fit: laneTabFitOf({
      available: ready ? available : 0,
      gap,
      tabs: measuredTabs,
      moreWidth: widths.more,
    }),
  }
}

/** `offsetWidth` は四捨五入した値なので、切り捨てられた端数の分を 1px 足す。箱が無い（まだ描いていない）なら 0。 */
function boxWidthOf(box?: Element): number {
  return box instanceof HTMLElement && box.offsetWidth > 0 ? box.offsetWidth + 1 : 0
}
