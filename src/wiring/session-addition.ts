// セッションを1件ずつ組み、起こしてレジストリに加えるところ。
// 開発用のインスタンスの起動時の1件も、手続き `sessionRegistry.add`・`POST /resident` の件も、同じ道（`addSession`）で加える。
// サーバに1つの入れ物（`StartupAssembly`）は `assembleStartup` が作ったものを受け取る。

import { createAchievementCache } from "../server/achievement/adapter/closed-issue.ts"
import type { Config } from "../server/core/config.ts"
import { readItemAsset } from "../server/item/adapter/item-asset.ts"
import { createBeadsStampReader } from "../server/repository/adapter/beads/beads.ts"
import type { SessionLaunchRequest } from "../server/session/core/command-session-port.ts"
import { createSessionRegistryCommands } from "../server/session/core/session-registry-command.ts"
import type { SessionRegistryEntry } from "../server/session/core/session-registry.ts"
import { createOpenTaskReader, twClaimsRunner } from "../server/usage/adapter/tw-claim-list.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"
import { wireAchievement } from "./achievement.ts"
import { wireArchitectureMap } from "./architecture-map.ts"
import { createCurrentCharacter } from "./current-character.ts"
import { wireRepository } from "./repository.ts"
import { wireResident } from "./resident.ts"
import type { WiredServerHandover } from "./server-handover.ts"
import type { ServerShutdown } from "./server-shutdown.ts"
import { type SessionAssembly, type StartedSession, startSession } from "./session-start.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { StartupAssembly } from "./startup-assembly.ts"
import type { SessionPlugins, StartupPrerequisites } from "./startup-prerequisite.ts"
import { wireTaskIntake } from "./task-intake.ts"
import {
  type ServedView,
  startViewDelivery,
  type ViewDeliveryResult,
  type ViewListening,
} from "./view-delivery.ts"
import { wireWorkflowSetting } from "./workflow-setting.ts"

/** 新規のセッションの最初の代。パックを覚えると、その回だけの指定（`TSUKUMO_CHARACTER`）や同梱の既定が次の起動の初期値として残る。 */
const NEW_SESSION_LAUNCH = {
  selection: { by: "initial" },
  chat: false,
  resume: { by: "new" },
} as const satisfies SessionLaunchRequest

/** セッションごとの入れ物を、セッションの作業場所の cwd から組み立てる。 */
export function assembleSession(
  config: Config,
  startup: StartupAssembly,
  workplace: SessionWorkplace,
  plugins: SessionPlugins,
): SessionAssembly {
  const { context, usageLogs, reportFailure } = startup
  const { cwd } = workplace
  const character = createCurrentCharacter(config, cwd, (place, error) => {
    reportFailure({ feature: "chat", place }, error)
  })

  // 成果の画面が Beads の読みを覚える入れ物も1つ（温めはセッション側が起こす）。
  // 印の読み手も1つで、成果のキャッシュとタスク一覧の見張りが同じものを使う（同時の読みは束ねられる）。
  const readBeadsStamp = createBeadsStampReader(cwd)
  const achievementCache = createAchievementCache(cwd, readBeadsStamp)
  const achievement = wireAchievement(context, workplace, achievementCache, usageLogs.diagnostic)
  const repository = wireRepository(context, workplace, usageLogs.diagnostic, readBeadsStamp)
  const architectureMap = wireArchitectureMap(context, workplace, usageLogs.diagnostic)
  const workflowSetting = wireWorkflowSetting(cwd, plugins.workflowTw)

  return {
    workplace,
    character,
    achievement,
    repository,
    architectureMap,
    workflowSetting,
    tokenUsageLog: usageLogs.tokenUsage.forSession(
      createOpenTaskReader(twClaimsRunner(plugins.workflowTw, cwd)),
    ),
    rpc: {
      ...repository.rpc,
      ...achievement.rpc,
      ...architectureMap.rpc,
      ...workflowSetting.rpc,
    },
  }
}

/**
 * セッションを加える口をつないで、ビューを配り始める。
 * `sessionAssembly` は、セッションが1件も無いあいだの読み取りに使うだけで、起こさない。
 */
export function serveView(options: {
  readonly config: Config
  readonly startup: StartupAssembly
  readonly sessionAssembly: SessionAssembly
  readonly prerequisites: StartupPrerequisites
  readonly listening: ViewListening
  readonly shutdown: ServerShutdown
  readonly handover: WiredServerHandover
  readonly devServer: boolean
}): Promise<ViewDeliveryResult> {
  const { config, startup, sessionAssembly, prerequisites, shutdown, handover } = options
  const { plugins } = prerequisites
  const { isSealed } = handover.seal
  return startViewDelivery({
    listening: options.listening,
    sessions: startup.sessions,
    receiversOf: (served) => {
      const addAt = async (workplace: SessionWorkplace): Promise<SessionSlot> => {
        const added = await handover.seal.admit(() =>
          addSession(
            config,
            startup,
            assembleSession(config, startup, workplace, plugins),
            plugins,
            served,
          ),
        )
        return added.slot
      }
      startup.worktree.attachSessionAdder(addAt)
      const taskIntake = wireTaskIntake({
        config,
        now: startup.context.now,
        record: startup.context.throwawayQuery,
        sessions: startup.sessions,
        workflowTw: plugins.workflowTw,
      })
      return {
        sessionRegistry: createSessionRegistryCommands<SessionWorkplace>({
          sessions: startup.sessions,
          occupyWorkplace: startup.worktree.occupyWorkplace,
          addAt,
          stopServer: () => {
            shutdown.begin(0)
          },
          restartServer: () =>
            handover.restart({
              token: served.token,
              listener: served.listener,
              closeView: served.close,
              beginShutdown: () => {
                shutdown.begin(0)
              },
              isStopping: shutdown.isStopping,
            }),
          isSealed,
          reportFailure: (error) => {
            startup.reportFailure({ feature: "session", place: "session-add" }, error)
          },
        }),
        receiveResidentRequest: wireResident({
          startup,
          shutdown,
          view: served,
          isSealed,
          addAt,
          intakeWorkingCount: taskIntake.workingCount,
        }),
        taskIntake,
      }
    },
    sessionlessRpc: { ...startup.rpc, ...sessionAssembly.rpc },
    bundle: prerequisites.bundle,
    serveItemAsset: (fileName, version) => readItemAsset(fileName, version),
    promptImageShelf: startup.promptImageShelf,
    reportImageShelf: startup.reportImageShelf,
    findArchivedReportImage: startup.reportArchive.findImage,
    diagnosticLog: startup.usageLogs.diagnostic,
    now: startup.context.now,
    devServer: options.devServer,
  })
}

/**
 * 組んだ1件を新規のセッションとして起こし、レジストリの並びの末尾に加える。
 * 配り始めてから呼ぶ。先に起こすと、ポートが取れずに終わるときに claude の子プロセスが残る。
 */
export function addSession(
  config: Config,
  startup: StartupAssembly,
  sessionAssembly: SessionAssembly,
  plugins: SessionPlugins,
  view: ServedView,
): Promise<SessionRegistryEntry<StartedSession>> {
  return startup.sessions.add((slot) =>
    startSessionAt(slot, NEW_SESSION_LAUNCH, {
      config,
      startup,
      sessionAssembly,
      plugins,
      view,
    }),
  )
}

/** 組んだ1件を、番号と最初の代の指定つきで起こす。レジストリには加えない。 */
export function startSessionAt(
  slot: SessionSlot,
  firstLaunch: SessionLaunchRequest,
  options: {
    readonly config: Config
    readonly startup: StartupAssembly
    readonly sessionAssembly: SessionAssembly
    readonly plugins: SessionPlugins
    readonly view: ServedView
  },
): Promise<StartedSession> {
  const { config, startup, sessionAssembly, plugins, view } = options
  return startSession({
    slot,
    firstLaunch,
    config,
    context: startup.context,
    sessionAssembly,
    usageLogs: startup.usageLogs,
    promptImageShelf: startup.promptImageShelf,
    reportImageShelf: startup.reportImageShelf,
    reportArchive: startup.reportArchive,
    viewUrl: view.url,
    plugins,
    claimStore: startup.sessionClaimShare.join(),
    welcomeKeeper: startup.welcomeKeeper.forSlot(slot),
    serverRpc: startup.rpc,
  })
}
