// サーバに1つの入れ物（記録の口・画像の棚・セッションレジストリ・占有の共有・迎えの覚え）の組み立て。
// ビューとセッションの両側へ同じものを渡す。両側が別の入れ物を持つと、片側が置いたものをもう片側が引けない。
// セッションごとの入れ物は `assembleSession` が作る。

import {
  createServerClock,
  millisecondsUntilNextLocalDay,
  todayLocalDateKey,
} from "../server/adapter/local-time.ts"
import { pruneChatImages } from "../server/chat/adapter/chat-archive.ts"
import { readOwnCheckoutRoot } from "../server/checkout/adapter/checkout-root.ts"
import type { Config } from "../server/core/config.ts"
import type { ReportArchiveStore } from "../server/report/adapter/report-archive-file.ts"
import {
  createReportImageShelf,
  type ReportImageShelf,
} from "../server/report/core/image/report-image-shelf.ts"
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
import { readMemory } from "../server/session/adapter/memory-reading.ts"
import { watchSessionBudget } from "../server/session/core/session-budget.ts"
import {
  createSessionRegistry,
  type SessionRegistry,
} from "../server/session/core/session-registry.ts"
import {
  createWelcomeKeeper,
  type WelcomeKeeper,
} from "../server/welcome-greeting/core/kept-welcome.ts"
import type { SwallowedFailurePlace } from "../shared/diagnostic/swallowed-failure.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"
import { wireAutoMemory } from "./auto-memory.ts"
import { switchedChatArchive } from "./chat-archive.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { wireReportArchive } from "./report-archive.ts"
import { wireSessionClaim } from "./session-claim.ts"
import type { SessionStartOptions, StartedSession } from "./session-start.ts"
import type { StartupPrerequisites } from "./startup-prerequisite.ts"
import { type WiredUsageLogs, wireTokenUsage, wireUsageLogs } from "./usage.ts"
import { userPlainWordReader } from "./user-plain-word.ts"
import type { WiringContext } from "./wiring-context.ts"
import { type WiredWorktree, wireWorktree } from "./worktree.ts"

export type StartupAssembly = {
  readonly context: WiringContext
  readonly usageLogs: WiredUsageLogs
  readonly reportFailure: (place: SwallowedFailurePlace, error: unknown) => void
  readonly pruneExpiredChatImages: () => void
  readonly promptImageShelf: PromptImageShelf
  readonly reportImageShelf: ReportImageShelf
  /** 書き込みの順を守る列を持つので、プロセスに1つ。 */
  readonly reportArchive: ReportArchiveStore
  /** サーバに1つの組み立てが返した `/rpc` の読み口を束ねたもの。 */
  readonly rpc: SessionStartOptions["serverRpc"]
  readonly sessions: SessionRegistry<StartedSession>
  readonly worktree: Omit<WiredWorktree, "rpc">
  /** 占有ファイルはプロセスに1つで、レジストリの全セッションがこの共有の `join` 越しに書く。 */
  readonly sessionClaimShare: SessionClaimShare
  readonly welcomeKeeper: WelcomeKeeper<SessionSlot>
}

/**
 * サーバに1つの入れ物を組み立てる。雑談の画像を日の始まりごとに消すタイマーと、休止の予算の見張りもここで仕掛ける。
 * `baseHome` は、セッションの占有を読むだけで合わせる本体のホーム。`residentCommit` は、常駐のサーバが起動したコミット。
 */
export function assembleStartup(
  config: Config,
  prerequisites: StartupPrerequisites,
  {
    baseHome,
    residentCommit,
  }: { readonly baseHome?: string; readonly residentCommit?: Promise<string | undefined> },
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
  const reportArchive = wireReportArchive(driver, reportFailure)
  const autoMemory = wireAutoMemory(context, usageLogs.diagnostic)
  const tokenUsage = wireTokenUsage(context, usageLogs.tokenUsage)
  const claimPlace = defaultSessionClaimPlace(baseHome)
  const sessionClaim = wireSessionClaim(claimPlace)
  const sessions = createSessionRegistry<StartedSession>()
  if (driver.kind === "sdk" && config.hibernateAfterMs !== undefined) {
    watchSessionBudget({
      sessions: () => sessions.entries().map(({ entry }) => entry.manager),
      readMemory,
    })
  }
  const worktree = wireWorktree({
    sessions,
    tools: { tw: prerequisites.plugins.workflowTw, env: config.inheritedEnv },
    ownCheckout: readOwnCheckoutRoot(),
    startedCommit: residentCommit,
    now: clock,
    reportAddFailure: (error) => {
      reportFailure({ feature: "session", place: "session-add" }, error)
    },
    reportProjectWriteFailure: (error) => {
      reportFailure({ feature: "session", place: "project-list-write" }, error)
    },
  })

  return {
    context,
    usageLogs,
    reportFailure,
    pruneExpiredChatImages,
    promptImageShelf: createPromptImageShelf(() => crypto.randomUUID()),
    reportImageShelf: createReportImageShelf(),
    reportArchive,
    rpc: {
      ...tokenUsage.rpc,
      ...sessionClaim.rpc,
      ...autoMemory.rpc,
      ...worktree.rpc,
      readUserPlainWords: userPlainWordReader(driver),
      listArchivedReports: reportArchive.list,
      readArchivedReport: reportArchive.read,
    },
    sessions,
    worktree,
    sessionClaimShare: createSessionClaimShare(
      createSessionClaimFile({
        place: claimPlace,
        reportFailure: (error) => {
          reportFailure({ feature: "session", place: "session-claim" }, error)
        },
      }),
    ),
    welcomeKeeper: createWelcomeKeeper<SessionSlot>(),
  }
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
