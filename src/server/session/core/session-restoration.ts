// 保存した件を、記録から1件ずつ戻すところ。

import type { SessionId } from "../../../shared/session/session-id.ts"
import type { RestorationFailure } from "../../../shared/session/session-restoration.ts"
import type { TranscriptPresence } from "../../session-driver/core/session/session-catalog.ts"
import type { SessionLaunchRequest } from "./command-session-port.ts"
import type { SavedSession } from "./saved-session.ts"
import type { SessionManager } from "./session-manager-port.ts"
import type { SessionRegistry } from "./session-registry.ts"

type RestorableSession = { readonly manager: Pick<SessionManager, "close" | "commandSession"> }

type SessionRestorationPorts<Session extends RestorableSession> = {
  readonly sessions: Pick<SessionRegistry<Session>, "holdings" | "restore" | "giveUp">
  readonly isExistingDirectory: (cwd: string) => Promise<boolean>
  readonly isOccupied: (sessionId: SessionId) => Promise<boolean>
  readonly transcriptPresence: (sessionId: SessionId) => Promise<TranscriptPresence>
  readonly start: (saved: SavedSession, firstLaunch: SessionLaunchRequest) => Promise<Session>
  readonly reportFailure: (error: unknown) => void
}

/** 塞いである件を並びの順に戻す。戻せない件は理由つきで残し、次の件へ進む。投げない。 */
export async function restoreSessions<Session extends RestorableSession>(
  ports: SessionRestorationPorts<Session>,
): Promise<void> {
  const { sessions } = ports
  for (const holding of sessions.holdings()) {
    if (holding.kind !== "restoring") {
      continue
    }
    const { saved } = holding
    try {
      const obstacle = await obstacleTo(saved, ports)
      if (obstacle === undefined) {
        await sessions.restore(saved.slot, () => startRestored(saved, ports))
      } else {
        sessions.giveUp(saved.slot, obstacle)
      }
    } catch (error) {
      ports.reportFailure(error)
      sessions.giveUp(saved.slot, "launch-failed")
    }
  }
}

async function obstacleTo<Session extends RestorableSession>(
  { cwd, sessionId }: SavedSession,
  ports: SessionRestorationPorts<Session>,
): Promise<RestorationFailure | undefined> {
  if (!(await ports.isExistingDirectory(cwd))) {
    return "cwd-missing"
  }
  if (sessionId === undefined) {
    return undefined
  }
  if (await ports.isOccupied(sessionId)) {
    return "occupied"
  }
  return (await ports.transcriptPresence(sessionId)) === "missing" ? "record-missing" : undefined
}

/** 履歴を畳み終えるまで待って返す。待たずに加えると、空の会話が一度見える。 */
async function startRestored<Session extends RestorableSession>(
  saved: SavedSession,
  ports: SessionRestorationPorts<Session>,
): Promise<Session> {
  const { pack, chat, sessionId } = saved
  const started = await ports.start(saved, {
    selection: { by: "restored", ...(pack === undefined ? {} : { name: pack }) },
    chat,
    resume: sessionId === undefined ? { by: "new" } : { by: "id", sessionId },
  })
  try {
    await started.manager.commandSession.driver()
    return started
  } catch (error) {
    await started.manager.close()
    throw error
  }
}
