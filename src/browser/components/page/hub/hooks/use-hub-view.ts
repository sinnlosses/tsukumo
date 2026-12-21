// ハブのページの表示。格子か、全面に広げた1部屋か。

import { useState } from "react"

/** 全面に広げた部屋は port で指す（番号は部屋の増減でずれる）。 */
export type HubView = { readonly kind: "grid" } | { readonly kind: "full"; readonly port: number }

export type HubViewModel = {
  readonly view: HubView
  readonly onExpand: (port: number) => void
  readonly onCollapse: () => void
}

export function useHubView(): HubViewModel {
  const [view, setView] = useState<HubView>({ kind: "grid" })
  return {
    view,
    onExpand: (port) => {
      setView({ kind: "full", port })
    },
    onCollapse: () => {
      setView({ kind: "grid" })
    },
  }
}
