// tsukumo-grid の格子が様子の要求で名乗ったオリジン。書き手は、入口が READY より先に付ける要求の受け口だけ。

import { create } from "zustand"

import type { GridOrigin } from "../lib/grid-key.ts"

/** `requests` は受けた要求の数で、要求のたびに様子を1回送り直す合図。 */
export type NamedGridOrigin =
  | { readonly kind: "none" }
  | { readonly kind: "named"; readonly origin: GridOrigin; readonly requests: number }

type GridOriginState = {
  readonly named: NamedGridOrigin
  readonly receiveRequest: (origin: GridOrigin) => void
}

export const useGridOrigin = create<GridOriginState>()((set) => ({
  named: { kind: "none" },
  receiveRequest: (origin) => {
    set(({ named }) => ({
      named: {
        kind: "named",
        origin,
        requests: (named.kind === "named" ? named.requests : 0) + 1,
      },
    }))
  },
}))
