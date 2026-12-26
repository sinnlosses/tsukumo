// ハブが並べる部屋の名前。ハブの部屋は tsukumo のプロセス1つなので、番号ではなくポートから決める。

import { roomName } from "../../src/browser/domain/room.ts"
import { DEFAULT_VIEW_PORT } from "../../src/server/core/view-port.ts"
import { isSessionSlot } from "../../src/shared/session/session-slot.ts"

/** 名前の付くポートの数（`roomName` の語彙の数）。 */
const NAMED_PORT_COUNT = 12

/** ポートに割り当たった部屋の名前。既定のポートが1番の名前で、語彙の外のポートは番号をそのまま名乗る。 */
export function hubRoomName(port: number): string {
  const slot = port - DEFAULT_VIEW_PORT + 1
  return isSessionSlot(slot) && slot <= NAMED_PORT_COUNT ? roomName(slot) : String(port)
}
