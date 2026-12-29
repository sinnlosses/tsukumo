// 端末からの頼み（`POST /resident`）の配線。受け手に、セッションの有無と追加・プロジェクトの追加・件の選択・ホスト・件数・終了の口を渡す。

import { readConfig } from "../server/core/config.ts"
import { presentView, type ViewPresentation } from "../server/host/core/view-presentation.ts"
import { isExistingDirectory } from "../server/resident/adapter/existing-directory.ts"
import {
  createResidentReceiver,
  type ResidentCommandPorts,
} from "../server/resident/core/resident-command.ts"
import type { ReceiveResidentRequest } from "../server/resident/core/resident-request.ts"
import type { SessionRegistry } from "../server/session/core/session-registry.ts"
import { sessionStatusOf } from "../shared/session/conversation-moment.ts"
import { sessionCensusOf } from "../shared/session/session-census.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"
import { SESSION_SLOT_QUERY_NAME } from "../shared/view-server/session-socket.ts"
import { createHost } from "./host.ts"
import type { ServerShutdown } from "./server-shutdown.ts"
import type { StartedSession } from "./session-start.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { StartupAssembly } from "./startup-assembly.ts"
import type { ServedView } from "./view-delivery.ts"
import type { WiredWorktree } from "./worktree.ts"

type ResidentSession = Pick<StartedSession, "manager">

export function wireResident(options: {
  readonly startup: {
    readonly sessions: Pick<SessionRegistry<ResidentSession>, "entries" | "holdings" | "select">
    readonly worktree: Pick<WiredWorktree, "occupyForOpening" | "enlistProject">
    readonly reportFailure: StartupAssembly["reportFailure"]
  }
  readonly shutdown: Pick<ServerShutdown, "begin" | "isStopping">
  readonly view: Pick<ServedView, "url" | "hasConnectedPage">
  readonly isSealed: () => boolean
  readonly addAt: (workplace: SessionWorkplace) => Promise<SessionSlot>
  readonly intakeWorkingCount: () => number
}): ReceiveResidentRequest {
  const { shutdown, view } = options
  const { sessions, worktree, reportFailure } = options.startup
  return createResidentReceiver({
    isExistingDirectory,
    occupyForOpening: worktree.occupyForOpening,
    addSession: ({ cwd, env }) => options.addAt({ cwd, inheritedEnv: env }),
    selectSlot: sessions.select,
    hasSession: () => sessions.holdings().some(({ kind }) => kind !== "unrestored"),
    enlistProject: worktree.enlistProject,
    present: async (env, slot) => {
      const url = slot === undefined ? view.url : slotUrl(view.url, slot)
      return { url, view: await presentFrom(env, url, view.hasConnectedPage()) }
    },
    census: () =>
      sessionCensusOf(
        sessions
          .entries()
          .map(({ entry }) => sessionStatusOf(entry.manager.commandSession.state())),
        options.intakeWorkingCount(),
      ),
    isStopping: shutdown.isStopping,
    isSealed: options.isSealed,
    stop: () => {
      shutdown.begin(0)
    },
    reportFailure: (error) => {
      reportFailure({ feature: "session", place: "session-add" }, error)
    },
  })
}

/** 端末の環境が選ぶホストで前に出す。 */
function presentFrom(
  env: Parameters<ResidentCommandPorts["present"]>[0],
  url: string,
  connected: boolean,
): Promise<ViewPresentation> {
  const config = readConfig(env)
  return config.openView && config.host !== "none"
    ? presentView(createHost(config), url, { connected })
    : Promise.resolve({ kind: "skipped" })
}

function slotUrl(viewUrl: string, slot: SessionSlot): string {
  const url = new URL(viewUrl)
  url.searchParams.set(SESSION_SLOT_QUERY_NAME, String(slot))
  return url.href
}
