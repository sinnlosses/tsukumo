// レジストリにセッションを加える・閉じる・全件ごとサーバを終えるコマンドの受け手。
// どれもレジストリそのものへの依頼で、1件のセッションの口（`CommandSession`）は受け取らない。

import type { CommandRefusalReason } from "../../../shared/command.ts"
import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { DispatchResult } from "../../core/command-receiver.ts"
import type { SessionManager } from "./session-manager-port.ts"
import type { SessionRegistry } from "./session-registry.ts"

/** 受け手がレジストリの1件から読むもの。 */
type RegisteredSession = { readonly manager: Pick<SessionManager, "close"> }

export type SessionAddition =
  | { readonly kind: "added"; readonly slot: SessionSlot }
  | { readonly kind: "refused"; readonly reason: CommandRefusalReason }

/** 加え終わるまで占有する作業場所。`release` は加え終わったか失敗したら1回だけ呼ぶ。 */
export type WorkplaceOccupation<Workplace> =
  | { readonly kind: "occupied"; readonly workplace: Workplace; readonly release: () => void }
  | { readonly kind: "refused"; readonly reason: CommandRefusalReason }

export type SessionRegistryCommands = {
  /** 受けてよい cwd に、新規のセッションを1件加える。投げない。 */
  readonly add: (cwd: string) => Promise<SessionAddition>
  /** 番号の指す1件を閉じる。閉じ終わりは待たない。 */
  readonly close: (slot: SessionSlot) => DispatchResult
  /** 全件を閉じてサーバを終える。終わりは待たない。 */
  readonly stopServer: () => void
}

export function createSessionRegistryCommands<Workplace>(ports: {
  readonly sessions: Pick<SessionRegistry<RegisteredSession>, "remove">
  /** `cwd` を受けてよいかを決め、受けるなら作業場所を占有する。投げない。 */
  readonly occupyWorkplace: (cwd: string) => Promise<WorkplaceOccupation<Workplace>>
  /** 作業場所に新規のセッションを1件起こしてレジストリに加え、番号を返す。起こせなければ投げる。 */
  readonly addAt: (workplace: Workplace) => Promise<SessionSlot>
  readonly stopServer: () => void
  readonly reportFailure: (error: unknown) => void
}): SessionRegistryCommands {
  const { sessions } = ports
  return {
    add: async (cwd) => {
      const occupation = await ports.occupyWorkplace(cwd)
      if (occupation.kind === "refused") {
        return occupation
      }
      try {
        return { kind: "added", slot: await ports.addAt(occupation.workplace) }
      } catch (error) {
        ports.reportFailure(error)
        return { kind: "refused", reason: FRAME_ERROR_REASON.sessionAddFailed }
      } finally {
        occupation.release()
      }
    },
    close: (slot) => {
      const closing = removeAndClose(sessions, slot)
      if (closing === undefined) {
        return { kind: "invalid", reason: FRAME_ERROR_REASON.sessionSlotVacant }
      }
      void closing
      return { kind: "ok" }
    },
    stopServer: ports.stopServer,
  }
}

/** 番号の指す1件を外してから閉じ、閉じ終わりを返す（閉じている途中の件を、購読や概況が引かないように）。番号が空いていれば undefined。 */
export function removeAndClose(
  sessions: Pick<SessionRegistry<RegisteredSession>, "remove">,
  slot: SessionSlot,
): Promise<void> | undefined {
  return sessions.remove(slot)?.manager.close()
}
