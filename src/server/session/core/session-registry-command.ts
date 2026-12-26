// レジストリにセッションを加える・閉じるコマンドの受け手。
// どちらもレジストリそのものへの依頼で、1件のセッションの口（`CommandSession`）は受け取らない。

import type { CommandRefusalReason } from "../../../shared/command.ts"
import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { DispatchResult } from "../../core/command-receiver.ts"
import type { SessionManager } from "./session-manager-port.ts"
import type { SessionRegistry } from "./session-registry.ts"

/** 受け手がレジストリの1件から読むもの。 */
type RegisteredSession<Workplace> = {
  readonly workplace: Workplace
  readonly manager: Pick<SessionManager, "close">
}

export type SessionAddition =
  | { readonly kind: "added"; readonly slot: SessionSlot }
  | { readonly kind: "refused"; readonly reason: CommandRefusalReason }

export type SessionRegistryCommands = {
  /** レジストリにある件と同じ cwd に、新規のセッションを1件加える。投げない。 */
  readonly add: (cwd: string) => Promise<SessionAddition>
  /** 番号の指す1件を外してから閉じる（閉じている途中の件を、購読や概況が引かないように）。 */
  readonly close: (slot: SessionSlot) => DispatchResult
}

export function createSessionRegistryCommands<Workplace extends { readonly cwd: string }>(ports: {
  readonly sessions: Pick<SessionRegistry<RegisteredSession<Workplace>>, "entries" | "remove">
  /** 作業場所に新規のセッションを1件起こしてレジストリに加え、番号を返す。起こせなければ投げる。 */
  readonly addAt: (workplace: Workplace) => Promise<SessionSlot>
  readonly reportFailure: (error: unknown) => void
}): SessionRegistryCommands {
  const { sessions } = ports
  return {
    add: async (cwd) => {
      const sameCwd = sessions.entries().find(({ entry }) => entry.workplace.cwd === cwd)
      if (sameCwd === undefined) {
        return { kind: "refused", reason: FRAME_ERROR_REASON.sessionAddCwdUnlisted }
      }
      try {
        return { kind: "added", slot: await ports.addAt(sameCwd.entry.workplace) }
      } catch (error) {
        ports.reportFailure(error)
        return { kind: "refused", reason: FRAME_ERROR_REASON.sessionAddFailed }
      }
    },
    close: (slot) => {
      const session = sessions.remove(slot)
      if (session === undefined) {
        return { kind: "invalid", reason: FRAME_ERROR_REASON.sessionSlotVacant }
      }
      session.manager.close()
      return { kind: "ok" }
    },
  }
}
