// 要求の番号から、それを受けるセッション1件の受け口を引くところ。

import { isSessionSlot, type SessionSlot } from "../../../../shared/session/session-slot.ts"
import { SESSION_SLOT_HEADER_NAME } from "../../../../shared/view-server/session-socket.ts"
import type { SessionRegistry } from "../../../session/core/session-registry.ts"

/** 番号から1件の受け口を引く口。 */
export type SessionEndpoints<Endpoint> = Pick<SessionRegistry<Endpoint>, "entries" | "find">

/** 番号の指す1件。番号が欠けていれば並びの先頭の件。指す件が無ければ undefined。 */
export function endpointAt<Endpoint>(
  endpoints: SessionEndpoints<Endpoint>,
  slot?: SessionSlot,
): Endpoint | undefined {
  return slot === undefined ? endpoints.entries()[0]?.entry : endpoints.find(slot)
}

/** 要求のヘッダの番号の指す1件。ヘッダが欠けている・番号として読めない・指す件が無ければ undefined。 */
export function addressedEndpoint<Endpoint>(
  endpoints: SessionEndpoints<Endpoint>,
  headers: Readonly<Record<string, string | readonly string[] | undefined>>,
): Endpoint | undefined {
  const slot = Number(headers[SESSION_SLOT_HEADER_NAME])
  return isSessionSlot(slot) ? endpoints.find(slot) : undefined
}
