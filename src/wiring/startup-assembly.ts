// ビューとセッションの両側が共有する入れ物の組み立てと、両側を起こして繋ぐところ。
// サーバに1つの入れ物（記録の口・画像の棚・ホスト・セッションレジストリ・占有の共有・迎えの覚え）は `assembleStartup` が、
// セッションごとの入れ物（Beads の読み・いま出すキャラクター）は `assembleSession` が1つずつ作って両側へ渡す。
// 両側が別の入れ物を持つと、片側が置いたものをもう片側が引けない。

import { createAchievementCache } from "../server/achievement/adapter/closed-issue.ts"
import {
  createServerClock,
  millisecondsUntilNextLocalDay,
  todayLocalDateKey,
} from "../server/adapter/local-time.ts"
import { pruneChatImages } from "../server/chat/adapter/chat-archive.ts"
import type { Config } from "../server/core/config.ts"
import type { Host } from "../server/host/core/host.ts"
import { readItemAsset } from "../server/item/adapter/item-asset.ts"
import {
  createReportImageShelf,
  type ReportImageShelf,
} from "../server/report/core/image/report-image-shelf.ts"
import { createBeadsStampReader } from "../server/repository/adapter/beads/beads.ts"
import { readHeadSha } from "../server/repository/adapter/change-count.ts"
import {
  createSessionClaimFile,
  defaultSessionClaimPlace,
} from "../server/session-driver/adapter/session-claim-file.ts"
import {
  createPromptImageShelf,
  type PromptImageShelf,
} from "../server/session-driver/core/prompt-image-shelf.ts"
import {
  createSessionClaimShare,
  type SessionClaimShare,
} from "../server/session-driver/core/session/session-claim.ts"
import {
  createSessionRegistry,
  type SessionRegistry,
  type SessionSlot,
} from "../server/session/core/session-registry.ts"
import { createOpenTaskReader, twClaimsRunner } from "../server/usage/adapter/tw-claim-list.ts"
import {
  createWelcomeKeeper,
  type WelcomeKeeper,
} from "../server/welcome-greeting/core/kept-welcome.ts"
import type { SwallowedFailurePlace } from "../shared/diagnostic/swallowed-failure.ts"
import { wireAchievement } from "./achievement.ts"
import { wireArchitectureMap } from "./architecture-map.ts"
import { wireAutoMemory } from "./auto-memory.ts"
import { switchedChatArchive } from "./chat-archive.ts"
import { createCurrentCharacter } from "./current-character.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { createHost } from "./host.ts"
import { wireRepository } from "./repository.ts"
import { wireSessionClaim } from "./session-claim.ts"
import { type SessionAssembly, type StartedSession, startSession } from "./session-start.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { SessionPlugins, StartupPrerequisites } from "./startup-prerequisite.ts"
import { type WiredUsageLogs, wireTokenUsage, wireUsageLogs } from "./usage.ts"
import { userPlainWordReader } from "./user-plain-word.ts"
import { startViewDelivery, type ViewDeliveryOptions } from "./view-delivery.ts"
import type { WiringContext } from "./wiring-context.ts"
import { wireWorkflowSetting } from "./workflow-setting.ts"

export type StartupAssembly = {
  readonly context: WiringContext
  readonly usageLogs: WiredUsageLogs
  readonly reportFailure: (place: SwallowedFailurePlace, error: unknown) => void
  readonly pruneExpiredChatImages: () => void
  readonly promptImageShelf: PromptImageShelf
  readonly reportImageShelf: ReportImageShelf
  readonly host: Host
  /** サーバに1つの組み立てが返した `/rpc` の読み口を束ねたもの。 */
  readonly rpc: Omit<ViewDeliveryOptions["rpc"], keyof SessionAssembly["rpc"]>
  readonly sessions: SessionRegistry<StartedSession>
  /** 占有ファイルはプロセスに1つで、レジストリの全セッションがこの共有の `join` 越しに書く。 */
  readonly sessionClaimShare: SessionClaimShare
  readonly welcomeKeeper: WelcomeKeeper<SessionSlot>
}

/** サーバに1つの入れ物を組み立てる。雑談の画像を日の始まりごとに消すタイマーもここで仕掛ける。 */
export function assembleStartup(
  config: Config,
  prerequisites: StartupPrerequisites,
): StartupAssembly {
  const { driver } = prerequisites
  // 保存先（`~/.tsukumo/` の下）を知っているところを増やさない。
  const usageLogs = wireUsageLogs({ driver })
  const clock = createServerClock(config.fixedClock)
  const reportFailure = failureDiagnostic(usageLogs.diagnostic, clock)
  const pruneExpiredChatImages = (): void => {
    pruneChatImages(todayLocalDateKey(clock), (error) => {
      reportFailure({ feature: "chat", place: "archive-image-prune" }, error)
    })
  }
  repeatAtEachLocalDayStart(pruneExpiredChatImages, clock)

  const context: WiringContext = {
    now: clock,
    driver,
    chatArchive: switchedChatArchive(driver),
    throwawayQuery: usageLogs.throwawayQuery.record,
  }
  const autoMemory = wireAutoMemory(context, usageLogs.diagnostic)
  const tokenUsage = wireTokenUsage(context, usageLogs.tokenUsage)
  const sessionClaim = wireSessionClaim()

  return {
    context,
    usageLogs,
    reportFailure,
    pruneExpiredChatImages,
    promptImageShelf: createPromptImageShelf(() => crypto.randomUUID()),
    reportImageShelf: createReportImageShelf(),
    host: createHost(config.host, config.cmuxWorkspaceId),
    rpc: {
      ...tokenUsage.rpc,
      ...sessionClaim.rpc,
      ...autoMemory.rpc,
      readUserPlainWords: userPlainWordReader(driver),
    },
    sessions: createSessionRegistry<StartedSession>(),
    sessionClaimShare: createSessionClaimShare(
      createSessionClaimFile({
        place: defaultSessionClaimPlace(),
        reportFailure: (error) => {
          reportFailure({ feature: "session", place: "session-claim" }, error)
        },
      }),
    ),
    welcomeKeeper: createWelcomeKeeper<SessionSlot>(),
  }
}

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
    headSha: readHeadSha(cwd),
    rpc: {
      ...repository.rpc,
      ...achievement.rpc,
      ...architectureMap.rpc,
      ...workflowSetting.rpc,
    },
  }
}

/**
 * ビューを配り始め、配れたら起動時のセッションを起こしてレジストリに加え、ビューに繋ぐ。
 * 先に配れることを確かめてから起こすので、ポートが取れずに終わるときに claude の子プロセスを残さない。
 */
export async function startViewAndSession(
  config: Config,
  startup: StartupAssembly,
  sessionAssembly: SessionAssembly,
  prerequisites: StartupPrerequisites,
  devServer: boolean,
): Promise<
  | { readonly kind: "ok"; readonly url: string; readonly port: number }
  | { readonly kind: "failed"; readonly reason: string }
> {
  const view = await startViewDelivery({
    portResolution: prerequisites.portResolution,
    rpc: { ...startup.rpc, ...sessionAssembly.rpc },
    bundle: prerequisites.bundle,
    character: sessionAssembly.character,
    serveItemAsset: (fileName, version) => readItemAsset(fileName, version),
    promptImageShelf: startup.promptImageShelf,
    reportImageShelf: startup.reportImageShelf,
    diagnosticLog: startup.usageLogs.diagnostic,
    now: startup.context.now,
    devServer,
  })
  if (view.kind === "failed") {
    return view
  }

  // セッションの印の目印は、実際に待ち受けているポートから決まる（`sessionTag`）。
  // 同じディレクトリで2つめを起こすとポートがずれるので、目印も分かれる。
  // 設定のポートではなく `view.port` を渡すこと。
  const { entry } = await startup.sessions.add((slot) =>
    startSession({
      config,
      context: startup.context,
      sessionAssembly,
      usageLogs: startup.usageLogs,
      promptImageShelf: startup.promptImageShelf,
      reportImageShelf: startup.reportImageShelf,
      viewPort: view.port,
      viewUrl: view.url,
      host: startup.host,
      plugins: prerequisites.plugins,
      claimStore: startup.sessionClaimShare.join(),
      welcomeKeeper: startup.welcomeKeeper.forSlot(slot),
    }),
  )
  view.connect(entry)
  return { kind: "ok", url: view.url, port: view.port }
}

/**
 * 次のローカルの日の始まりごとに `task` を呼ぶ。タイマーはプロセスを生かし続けない。
 * 境目の直前に起きて同じ日のまま呼ばないよう、少し遅らせて起きる。
 * 起きても `now` が進んでいない（凍らせた時計）なら次を仕掛けない。境目の直前で凍っていると短い間隔で回り続けるため。
 */
function repeatAtEachLocalDayStart(task: () => void, now: () => number): void {
  const armedAt = now()
  const timer = setTimeout(
    () => {
      task()
      if (now() !== armedAt) {
        repeatAtEachLocalDayStart(task, now)
      }
    },
    millisecondsUntilNextLocalDay(now) + DAY_START_MARGIN_MS,
  )
  timer.unref()
}

/** 日の境目から起きるまでの遅れ。 */
const DAY_START_MARGIN_MS = 1_000
