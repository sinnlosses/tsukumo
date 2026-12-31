// セッションごとの最終レポートの索引を読む一続き。同じ呼び出しで、セッションの一覧も読み直す。

import type { ArchivedReportListing } from "../../../shared/session/report-archive.ts"
import type { SessionChoice } from "../../../shared/session/session-choice.ts"
import {
  type SessionReportListing,
  sessionReportIndex,
} from "../../../shared/session/session-report-index.ts"
import type {
  ListedSessionIds,
  SessionCatalogRefresh,
} from "../../session-driver/core/session/session-catalog.ts"
import type { CommandSession } from "./command-session-port.ts"

export type SessionReportReadPorts = {
  readonly session: Pick<CommandSession, "state" | "generation">
  readonly listArchivedReports: () => Promise<ArchivedReportListing>
  readonly project: string
  readonly refreshSessions: () => Promise<SessionCatalogRefresh>
  readonly listSessions: (pack: string, chat: boolean) => Promise<readonly SessionChoice[]>
  readonly listedIds: () => Promise<ListedSessionIds>
}

/** 読み直した一覧を採ったときだけ、`current` を持たせずに `sessions-changed` を流す。 */
export function createSessionReportRead(
  ports: SessionReportReadPorts,
): () => Promise<SessionReportListing> {
  const refreshAndAnnounce = async (): Promise<void> => {
    const { character, chatMode } = ports.session.state()
    // 待つ間に起こし直しても、流すのは頼まれたときの代にする（閉じた代の `emit` は黙って捨てる）。
    const generation = ports.session.generation()
    if ((await ports.refreshSessions()) === "refreshed" && character !== undefined) {
      generation.emit({
        kind: "sessions-changed",
        sessions: await ports.listSessions(character.pack, chatMode),
      })
    }
  }
  return async () => {
    const [listing] = await Promise.all([ports.listArchivedReports(), refreshAndAnnounce()])
    if (listing.kind === "unreadable") {
      return listing
    }
    const listed = await ports.listedIds()
    return {
      kind: "listed",
      reports: sessionReportIndex(
        listing.rows,
        ports.project,
        (sessionId) => listed.kind === "unread" || listed.ids.has(sessionId),
      ),
    }
  }
}
