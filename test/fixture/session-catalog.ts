// セッションの一覧（`createSessionCatalog`）を作るテストが共有する、ピンの保存先と SDK の口の代役。

import type {
  SessionPinStore,
  TranscriptPresence,
} from "../../src/server/session-driver/core/session/session-catalog.ts"
import type { SessionId } from "../../src/shared/session/session-id.ts"

/** メモリだけのピンの保存先。いま保存先にあるピンを `saved` で読める。 */
export type MemoryPinStore = SessionPinStore & {
  readonly saved: () => ReadonlyMap<SessionId, number>
}

export function createMemoryPinStore(
  initial: ReadonlyMap<SessionId, number> = new Map(),
): MemoryPinStore {
  let saved = initial
  return {
    readAll: () => saved,
    add: (sessionId, pinnedAt) => {
      if (!saved.has(sessionId)) {
        saved = new Map(saved).set(sessionId, pinnedAt)
      }
    },
    remove: (sessionId) => {
      saved = new Map([...saved].filter(([candidate]) => candidate !== sessionId))
    },
    saved: () => saved,
  }
}

/** ピンを扱わないテストへ渡す口（ピンは無く、日数は既定、transcript はいつも見つかり、題はいつも書ける）。 */
export function pinlessCatalogPorts(): {
  readonly readCleanupPeriodDays: () => Promise<unknown>
  readonly transcriptPresence: () => Promise<TranscriptPresence>
  readonly pinStore: SessionPinStore
  readonly writeTitle: () => Promise<"written" | "failed">
} {
  return {
    readCleanupPeriodDays: () => Promise.resolve(undefined),
    transcriptPresence: () => Promise.resolve("found"),
    pinStore: createMemoryPinStore(),
    writeTitle: () => Promise.resolve("written"),
  }
}
