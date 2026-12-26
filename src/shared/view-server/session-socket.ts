// WebSocket の経路名とトークンのクエリ名と、要求の宛先のセッションを載せるヘッダ。

import type { SessionSlot } from "../session/session-slot.ts"

/** WebSocket の経路。 */
export const SESSION_SOCKET_PATH = "/ws"

/** 起動トークンを載せるクエリの名前（`/ws?t=<token>`）。 */
export const SESSION_TOKEN_QUERY_NAME = "t"

/** コマンドと `/rpc` の読み取りが、宛先のセッションの番号（`SessionSlot`）を10進で載せるヘッダの名前。 */
export const SESSION_SLOT_HEADER_NAME = "x-tsukumo-session-slot"

/** 宛先の番号を載せたヘッダ。番号が無ければ何も載せない。 */
export function slotHeaders(slot?: SessionSlot): Readonly<Record<string, string>> {
  return slot === undefined ? {} : { [SESSION_SLOT_HEADER_NAME]: String(slot) }
}
