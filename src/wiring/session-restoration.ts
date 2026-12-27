// 常駐のサーバが、保存した件を記録から戻す配線。

import type { Config } from "../server/core/config.ts"
import { isExistingDirectory } from "../server/resident/adapter/existing-directory.ts"
import { transcriptPresence } from "../server/session-driver/adapter/sdk/sdk-session.ts"
import { createSessionClaim } from "../server/session-driver/core/session/session-claim.ts"
import { restoreSessions } from "../server/session/core/session-restoration.ts"
import { assembleSession, startSessionAt } from "./session-addition.ts"
import type { StartupAssembly } from "./startup-assembly.ts"
import type { SessionPlugins } from "./startup-prerequisite.ts"
import type { ServedView } from "./view-delivery.ts"

/** 疑似セッションの ID は全件が同じで transcript も無いので、占有と記録を確かめない。 */
export function restoreResidentSessions(options: {
  readonly config: Config
  readonly startup: StartupAssembly
  readonly plugins: SessionPlugins
  readonly view: ServedView
}): Promise<void> {
  const { config, startup, plugins, view } = options
  const checksRecord = startup.context.driver.kind === "sdk"
  const claim = createSessionClaim(startup.sessionClaimShare.join())
  return restoreSessions({
    sessions: startup.sessions,
    isExistingDirectory,
    isOccupied: (sessionId) =>
      checksRecord ? claim.isOccupied(sessionId) : Promise.resolve(false),
    transcriptPresence: (sessionId) =>
      checksRecord ? transcriptPresence(sessionId) : Promise.resolve("found"),
    start: ({ slot, cwd }, firstLaunch) =>
      startSessionAt(slot, firstLaunch, {
        config,
        startup,
        sessionAssembly: assembleSession(
          config,
          startup,
          { cwd, inheritedEnv: config.inheritedEnv },
          plugins,
        ),
        plugins,
        view,
      }),
    reportFailure: (error) => {
      startup.reportFailure({ feature: "session", place: "session-restoration" }, error)
    },
  })
}
