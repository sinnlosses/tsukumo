// セッションを1つ起こす配線。
// 機能ごとの組み立て（`wire<機能>`）を並べ、`createSessionManager` と、このセッション1件ぶんのルータ（`createCommandRouter`・`createRpcRouter`）へ結ぶ。

import { basename, dirname } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import type { CharacterPack } from "../server/character-pack/adapter/character-pack.ts"
import { type Config, readConfig } from "../server/core/config.ts"
import type { ReportArchiveStore } from "../server/report/adapter/report-archive-file.ts"
import { readReportImageFile } from "../server/report/adapter/report-image-file.ts"
import type { ReportImageShelf } from "../server/report/core/image/report-image-shelf.ts"
import { runGit } from "../server/repository/adapter/git.ts"
import type { PromptImageShelf } from "../server/session-driver/core/prompt-image-shelf.ts"
import type { SessionClaimStore } from "../server/session-driver/core/session/session-claim.ts"
import type { SessionReportProcedurePorts } from "../server/session/adapter/session-report-procedure.ts"
import type { SessionLaunchRequest } from "../server/session/core/command-session-port.ts"
import { EVENT_BATCH_INTERVAL_MS } from "../server/session/core/event/event-batch.ts"
import type { SessionManager } from "../server/session/core/session-manager-port.ts"
import { createSessionManager } from "../server/session/core/session-manager.ts"
import { createSessionReportRead } from "../server/session/core/session-report-read.ts"
import type { IntakeVoice } from "../server/task-intake/core/task-intake-draft.ts"
import type { TokenUsageLog } from "../server/usage/core/token-usage.ts"
import {
  createRpcHandler,
  type SessionReadEndpoint,
} from "../server/view-server/adapter/rpc-bridge.ts"
import {
  createCommandHandler,
  type SessionCommandEndpoint,
} from "../server/view-server/adapter/rpc/session-socket.ts"
import type { SlotWelcomeKeeper } from "../server/welcome-greeting/core/kept-welcome.ts"
import { expressionChoices } from "../shared/character-pack/expression-choice.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"
import type { wireAchievement } from "./achievement.ts"
import type { wireArchitectureMap } from "./architecture-map.ts"
import { wireCharacterPack } from "./character-pack.ts"
import { wireChat } from "./chat.ts"
import type { CurrentCharacter } from "./current-character.ts"
import { wireDiagnostic } from "./diagnostic.ts"
import { wireDiary } from "./diary.ts"
import { createHost, wireHost } from "./host.ts"
import { wireItem } from "./item.ts"
import { wirePresentScene } from "./present-scene.ts"
import { wireReportExport } from "./report-export.ts"
import type { wireRepository } from "./repository.ts"
import { createCommandRouter, createRpcRouter, type RpcRouterPorts } from "./router.ts"
import { wireSessionLaunch } from "./session-launch.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { SessionPlugins } from "./startup-prerequisite.ts"
import { type WiredUsageLogs, wireUsageReview } from "./usage.ts"
import { userPlainWordReader, wireUserPlainWord } from "./user-plain-word.ts"
import { wireWelcomeGreeting } from "./welcome-greeting.ts"
import type { WiringContext } from "./wiring-context.ts"
import type { wireWorkflowSetting } from "./workflow-setting.ts"

/** セッションごとの入れ物。`assembleSession` がセッションの作業場所の cwd から作る。 */
export type SessionAssembly = {
  readonly workplace: SessionWorkplace
  /** いま出しているキャラクター。起こすパックを決めるのも覚えるのもこれ越し。 */
  readonly character: CurrentCharacter
  readonly achievement: ReturnType<typeof wireAchievement>
  readonly repository: ReturnType<typeof wireRepository>
  readonly architectureMap: ReturnType<typeof wireArchitectureMap>
  readonly workflowSetting: ReturnType<typeof wireWorkflowSetting>
  /** このセッションの着手中のタスクの読み手を結んだ、トークン消費の書く口。 */
  readonly tokenUsageLog: TokenUsageLog
  /** このセッションの組み立てが返した `/rpc` の読み口を束ねたもの。 */
  readonly rpc: ReturnType<typeof wireRepository>["rpc"] &
    ReturnType<typeof wireAchievement>["rpc"] &
    ReturnType<typeof wireArchitectureMap>["rpc"] &
    ReturnType<typeof wireWorkflowSetting>["rpc"]
}

export type SessionStartOptions = {
  readonly slot: SessionSlot
  readonly firstLaunch: SessionLaunchRequest
  readonly config: Config
  readonly context: WiringContext
  readonly sessionAssembly: SessionAssembly
  /** 日付ごとの記録の口。ビューの配信が引く token-usage・diagnostic と同じものを渡す（`wireUsageLogs`）。 */
  readonly usageLogs: WiredUsageLogs
  /** 依頼に添えた画像の原寸の格納先。ビューの配信が引く格納先と同じ1つを渡す。 */
  readonly promptImageShelf: PromptImageShelf
  /** `image` の部品の画像の格納先。ビューの配信が引く格納先と同じ1つを渡す。 */
  readonly reportImageShelf: ReportImageShelf
  readonly reportArchive: ReportArchiveStore
  readonly plugins: SessionPlugins
  /** このセッション1件ぶんの占有の書き置き（`SessionClaimShare` の `join`）。 */
  readonly claimStore: SessionClaimStore
  /** このセッションの番号1つぶんの迎えの覚え（`WelcomeKeeper` の `forSlot`）。 */
  readonly welcomeKeeper: SlotWelcomeKeeper
  /** サーバに1つの組み立てが返した `/rpc` の読み口を束ねたもの。 */
  readonly serverRpc: Omit<RpcRouterPorts, keyof SessionAssembly["rpc"] | keyof SessionReadPorts>
}

/** `/rpc` の読み口のうち、起こしたセッションから引くもの。 */
export type SessionReadPorts = Pick<
  SessionManager,
  "refreshTasks" | "readContextUsage" | "readPlanUsage" | "readSessionDigest" | "readSessionTurns"
> &
  SessionReportProcedurePorts

/** 起こしたセッションと、開いたタブがそれを触る手続きの受け口。 */
export type StartedSession = {
  readonly manager: SessionManager
  readonly workplace: SessionWorkplace
  /** `/character/<pack>/<file>` に配る1件の出どころ。 */
  readonly serveCharacterAsset: CurrentCharacter["serveAsset"]
  /** いま起きているキャラクターの人格と表情の選択肢。起こすまでは人格が空で、表情は既定だけ。 */
  readonly readIntakeVoice: () => IntakeVoice
} & SessionCommandEndpoint &
  SessionReadEndpoint

/** セッションを1つ起こし、開いたタブから触れる窓口を返す。 */
export async function startSession(options: SessionStartOptions): Promise<StartedSession> {
  const { config, promptImageShelf, usageLogs, context, sessionAssembly } = options
  const { workplace, character, repository, achievement } = sessionAssembly
  const diagnosticLog = usageLogs.diagnostic
  const archiveProject = resolveArchiveProjectName(workplace.cwd)
  // 成果の画面を初めて開く前に `bd list` を済ませておく（読みは覚えられ、同時の読みは束ねられる）。
  // 待たない。起動の流れはこの読みを待たずに進む。
  achievement.warmUp()
  // 最初のタブが繋がったら解ける約束。
  const firstViewer = Promise.withResolvers<void>()

  const diary = wireDiary(context, workplace)
  const welcomeGreeting = wireWelcomeGreeting(
    context,
    workplace,
    diagnosticLog,
    options.welcomeKeeper,
  )
  const usageReview = wireUsageReview(context, workplace, options.plugins.mountWorkflowPlugin)
  const item = wireItem(workplace)
  const presentScene = wirePresentScene({
    doneToday: achievement.doneToday,
    nextTask: repository.nextTask,
    draftBacklog: repository.draftBacklog,
    experienceMetric: usageLogs.experienceMetric,
    wait: (ms) => sleep(ms),
  })
  // 起こし直しとキャラクターの切り替えで替わるので、起こすたびに覚え直す。
  let launchedPack: CharacterPack | undefined = undefined
  const launch = wireSessionLaunch({
    context,
    workplace,
    slot: options.slot,
    config,
    character,
    itemsEvent: item.itemsEvent,
    claimStore: options.claimStore,
    plugins: options.plugins,
    firstViewer: firstViewer.promise,
    diagnosticLog,
    presentSceneSourceOf: presentScene.sourceOf,
    onLaunch: (seed, onEvent, restored) => {
      launchedPack = seed.pack
      diary.noteLaunched(seed)
      usageReview.noteLaunched(seed)
      const observeWelcome = welcomeGreeting.noteLaunched(seed, onEvent, restored)
      return (event, reception) => {
        observeWelcome(event, reception)
        presentScene.observe(event)
      }
    },
  })
  const chat = wireChat(context, workplace, character)
  const host = wireHost(workplace, createHost(readConfig(workplace.inheritedEnv)))
  const characterPack = wireCharacterPack(context, workplace, character, diagnosticLog)

  const project = await archiveProject
  const manager = createSessionManager({
    // 時刻はエポックミリ秒の数のまま渡す（`Temporal.Instant` にしない）。
    // 両側で回す畳み込みが比較と引き算にしか使わず、数なら偽の時計も数で済む。
    now: context.now,
    firstLaunch: options.firstLaunch,
    batchIntervalMs: EVENT_BATCH_INTERVAL_MS,
    chatArchive: context.chatArchive,
    // 会話のアーカイブに仕事の行として書く `project`。セッションを作るときに1回だけ取る。
    project,
    tokenUsageLog: sessionAssembly.tokenUsageLog,
    contextUsageLog: usageLogs.context,
    experienceMetricLog: usageLogs.experienceMetric,
    diagnosticLog,
    reportUsageLog: usageLogs.report,
    userPlainWords: userPlainWordReader(context.driver),
    promptImageShelf,
    reportImageShelf: options.reportImageShelf,
    reportArchive: options.reportArchive,
    readReportImage: (path, notModifiedAfter) =>
      readReportImageFile(workplace.cwd, path, notModifiedAfter),
    ...launch.manager,
    ...chat.manager,
    ...usageReview.manager,
    ...repository.manager,
    ...sessionAssembly.architectureMap.manager,
  })
  const commandRouter = createCommandRouter({
    session: {
      promptImageShelf,
      ...launch.sessionCommands,
      ...achievement.sessionCommands,
      ...diary.sessionCommands,
    },
    characterPack: characterPack.commands,
    item: item.commands,
    chat: chat.commands,
    usageReview: usageReview.commands,
    host: host.commands,
    reportExport: wireReportExport(context, {
      state: () => manager.commandSession.state(),
      reportImageShelf: options.reportImageShelf,
    }),
    reportArchive: options.reportArchive,
    userPlainWord: wireUserPlainWord(context),
    workflowSetting: sessionAssembly.workflowSetting.commands,
    diagnostic: wireDiagnostic(context, diagnosticLog).commands,
    experienceMetric: { recordSplit: manager.recordSplit },
  })
  return {
    manager: {
      ...manager,
      close: () => {
        const closing = manager.close()
        usageReview.close()
        launch.releaseSessionClaim()
        return closing
      },
      subscribe: (send) => {
        const unsubscribe = manager.subscribe(send)
        firstViewer.resolve()
        return unsubscribe
      },
    },
    workplace,
    serveCharacterAsset: character.serveAsset,
    readIntakeVoice: () => ({
      persona: launchedPack?.persona ?? "",
      expressions: expressionChoices(launchedPack?.definition),
    }),
    commandHandler: createCommandHandler(commandRouter),
    readHandler: createRpcHandler(
      createRpcRouter({
        ...options.serverRpc,
        ...sessionAssembly.rpc,
        refreshTasks: manager.refreshTasks,
        readContextUsage: manager.readContextUsage,
        readPlanUsage: manager.readPlanUsage,
        readSessionDigest: manager.readSessionDigest,
        readSessionTurns: manager.readSessionTurns,
        listSessionReports: createSessionReportRead({
          session: manager.commandSession,
          listArchivedReports: options.reportArchive.list,
          project,
          ...launch.sessionList,
        }),
      }),
    ),
  }
}

/**
 * 会話のアーカイブの `project`（`docs/architecture/chat-mode.md`「会話のアーカイブ」）を取る。
 * 共有の `.git` の親ディレクトリの名前で、`git` が無い・リポジトリでないときは `cwd` の最後の名前
 * （ハッシュは付けず、取れないときも諦めずに `cwd` へ落ちる）。
 */
async function resolveArchiveProjectName(cwd: string): Promise<string> {
  const result = await runGit(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  const gitDir = result.kind === "output" ? result.stdout.trim() : ""
  return gitDir === "" ? basename(cwd) : basename(dirname(gitDir))
}
