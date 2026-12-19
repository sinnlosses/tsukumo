// 格子が名乗ったオリジンへ一覧の行の様子を送る、描かない部品。

import type { NamedGridOrigin } from "../../../../../stores/grid-origin.ts"
import { useGridRoomDigest } from "./hooks/use-grid-room-digest.ts"

export function GridRoomDigestSender(props: {
  readonly named: Extract<NamedGridOrigin, { readonly kind: "named" }>
}): undefined {
  useGridRoomDigest(props.named)
  return undefined
}
