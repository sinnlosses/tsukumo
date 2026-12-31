// セッションを起こす配線。
// どの駆動で起こすか（本物の SDK か疑似セッションの fake driver か）をここで決める。
// 起こす順序そのものは `createSessionLaunch` に任せる（起動時も起こし直しも同じ関数を通る）。

import type { CharacterPack } from "../server/character-pack/adapter/character-pack.ts"
import { readRememberedLines } from "../server/chat/adapter/persona-memory.ts"
import { readChatTopics } from "../server/chat/core/consolidation/chat-consolidation.ts"
import type { Config } from "../server/core/config.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import { fakeLauncher } from "../server/session-driver/adapter/fake/fake-driver.ts"
import { readFakeRestoredEvents } from "../server/session-driver/adapter/fake/fake-session-resume.ts"
import { isFolderTrusted } from "../server/session-driver/adapter/sdk/claude-folder-trust.ts"
import { startSdkDriver } from "../server/session-driver/adapter/sdk/sdk-driver.ts"
import { readRestoredEvents } from "../server/session-driver/adapter/sdk/sdk-session.ts"
import {
  createHibernatingDriver,
  type LaunchSettings,
} from "../server/session-driver/core/hibernation.ts"
import type { PresentSceneSource } from "../server/session-driver/core/present-scene-keeper.ts"
import type {
  AwakeDriver,
  SessionDriver,
  SessionStart,
} from "../server/session-driver/core/session-driver.ts"
import {
  createSessionClaim,
  type SessionClaimStore,
} from "../server/session-driver/core/session/session-claim.ts"
import { sessionTag } from "../server/session-driver/core/session/session-mark.ts"
import {
  readRememberedBackgroundModels,
  readRememberedDefaults,
  readRememberedGearPreferences,
  readRememberedSessionDefault,
  readRememberedSpeakingPace,
} from "../server/session/adapter/remembered-default.ts"
import type { SessionCommandPorts } from "../server/session/core/session-command.ts"
import {
  createSessionLaunch,
  type SessionLaunchSeed,
} from "../server/session/core/session-launch.ts"
import type {
  EventReception,
  SessionManagerOptions,
} from "../server/session/core/session-manager-port.ts"
import type { SessionReportReadPorts } from "../server/session/core/session-report-read.ts"
import { appearancePromptPart } from "../server/system-prompt/core/appearance-prompt.ts"
import {
  takeSystemPromptAppend,
  toSystemPromptMode,
} from "../server/system-prompt/core/system-prompt.ts"
import { expressionChoices, expressionNames } from "../shared/character-pack/expression-choice.ts"
import type { DiagnosticEntry } from "../shared/diagnostic/diagnostic-record.ts"
import type { SwallowedFailurePlace } from "../shared/diagnostic/swallowed-failure.ts"
import type { RestoredEvent, SessionEvent } from "../shared/session/session-event.ts"
import type { SessionId } from "../shared/session/session-id.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"
import type { CurrentCharacter } from "./current-character.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import {
  rememberBackgroundModels,
  rememberGearPreference,
  rememberSessionDefault,
  rememberSpeakingPace,
} from "./remembered-default.ts"
import { chooseSessionCatalog } from "./session-catalog.ts"
import { chatMemoryOf, sessionMode } from "./session-mode.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { SessionPlugins } from "./startup-prerequisite.ts"
import { userPlainWordReader } from "./user-plain-word.ts"
import { fakeSceneOf, type WiringContext } from "./wiring-context.ts"

export function wireSessionLaunch(options: {
  readonly context: WiringContext
  readonly workplace: SessionWorkplace
  readonly slot: SessionSlot
  readonly config: Config
  /** いま出しているキャラクター。起こすパックを決めるのも覚えるのもこれ越し。 */
  readonly character: CurrentCharacter
  /** 起こすたびに流す、いまのアイテムの一覧と席（`wireItem` の `itemsEvent`）。 */
  readonly itemsEvent: () => SessionEvent
  /** このセッション1件ぶんの占有の書き置き（`SessionClaimShare` の `join`）。 */
  readonly claimStore: SessionClaimStore
  readonly plugins: SessionPlugins
  /** 最初のタブが繋がったら解ける約束。fake driver は疑似セッションをここから流し始める。本物の駆動は待たない。 */
  readonly firstViewer: Promise<void>
  /**
   * 駆動を起こす直前に、起こす代の種とその代で受け取る関数を受け取る口。
   * `restored` は、その代で組み直して流し終えた履歴で解ける（新規で起こした・読めなかったときは空）。
   * 戻り値は、その代で受け取る関数に流れた出来事と、代が受けた結果を観る口（その代が続くあいだ、流れた出来事ごとに呼ぶ）。
   */
  readonly onLaunch: (
    seed: SessionLaunchSeed<CharacterPack>,
    onEvent: (event: SessionEvent) => void,
    restored: Promise<readonly RestoredEvent[]>,
  ) => (event: SessionEvent, reception: Exclude<EventReception, "dropped">) => void
  /** 診断ログの書き込みの関数。握りつぶした失敗（履歴の組み直し・覚えたことの書き込み）を書く。 */
  readonly diagnosticLog: DiagnosticLog
  /** 起こす代の組み直した履歴から、いまの様子の駆動の外の材料を読む口を作る。 */
  readonly presentSceneSourceOf: (restored: Promise<readonly RestoredEvent[]>) => PresentSceneSource
}): {
  readonly manager: Pick<SessionManagerOptions, "launchSession" | "hibernateAfterMs">
  readonly sessionCommands: Pick<
    SessionCommandPorts,
    | "rememberSessionDefault"
    | "rememberBackgroundModels"
    | "rememberSpeakingPace"
    | "rememberGearPreference"
    | "readRememberedDefaults"
    | "reserveSession"
    | "withdrawSessionClaim"
    | "setSessionPin"
    | "renameSession"
    | "isSessionOccupied"
  >
  readonly sessionList: Pick<
    SessionReportReadPorts,
    "refreshSessions" | "listSessions" | "listedIds"
  >
  /** このセッションのIDを占有ファイルから外す（セッションを閉じるとき）。 */
  readonly releaseSessionClaim: () => void
} {
  const { context, workplace, slot, config, character } = options
  const reportFailure = failureDiagnostic(options.diagnosticLog, context.now)
  // 印の付いたセッションの一覧。ここで1回読み始め、起こし直しはメモリの一覧から切り替え先を出す。
  const sessionCatalog = chooseSessionCatalog(context, workplace, slot, reportFailure)
  const sessionClaim = createSessionClaim(options.claimStore)
  return {
    manager: {
      launchSession: createSessionLaunch<CharacterPack>({
        choosePack: (selection) => character.choose(selection),
        rememberPack: (pack) => character.remember(pack),
        // 覚えた既定は起こすたびに読む（歯車で書き換えたあと、起こし直しで効く）。
        readSessionDefault: () => readRememberedSessionDefault(),
        readBackgroundModels: () => readRememberedBackgroundModels(),
        readSpeakingPace: () => readRememberedSpeakingPace(),
        readGearPreferences: () => readRememberedGearPreferences().values,
        characterEvent: () => character.event(),
        itemsEvent: options.itemsEvent,
        readChatTopics: (pack) => readChatTopics(chatMemoryOf(pack, context).chatSummary),
        readRememberedLines: (pack) => readRememberedLines(pack),
        listSessions: (pack, chat) => sessionCatalog.listChoices(sessionTag(pack.name, chat, slot)),
        refreshSessions: () => sessionCatalog.refresh(),
        noteSessionMarked: (sessionId, pack, chat) =>
          sessionCatalog.noteMarked(sessionId, sessionTag(pack.name, chat, slot)),
        noteSessionTitled: (sessionId, title) => sessionCatalog.noteTitled(sessionId, title),
        startDriver: (seed, onEvent, restored, onSessionMarked, onSessionTitled) => {
          const observeClaim = sessionClaim.noteLaunched(seed.start)
          const observe = options.onLaunch(seed, onEvent, restored)
          const watched = (event: SessionEvent): void => {
            const reception = onEvent(event)
            if (reception !== "dropped") {
              observe(event, reception)
              observeClaim(event)
            }
          }
          const presentSceneSource = options.presentSceneSourceOf(restored)
          return startDriver({
            seed,
            context,
            workplace,
            slot,
            claudeConfigDir: config.claudeConfigDir,
            disallowedTools: config.disallowedTools,
            turnStepLimit: config.turnStepLimit,
            ...options.plugins,
            firstViewer: options.firstViewer,
            onSessionMarked,
            onSessionTitled,
            onEvent: watched,
            presentSceneSource: () => presentSceneSource,
            reportFailure,
            appendDiagnostic: (entry) => options.diagnosticLog.append([entry]),
          })
        },
        restoreEvents: (resumed, pack) => {
          const { driver } = context
          switch (driver.kind) {
            case "sdk":
              return readRestoredEvents(resumed, expressionChoices(pack.definition))
            case "fake":
              return Promise.resolve(
                readFakeRestoredEvents(
                  driver.session,
                  resumed,
                  expressionNames(expressionChoices(pack.definition)),
                ),
              )
            default:
              return driver satisfies never
          }
        },
        diagnosticLog: options.diagnosticLog,
        now: context.now,
      }),
      hibernateAfterMs: config.hibernateAfterMs,
    },
    sessionCommands: {
      // 歯車から届いた既定は、覚えてから画面へ流し直すだけ（いまのセッションには効かない）。
      rememberSessionDefault: (change) => rememberSessionDefault(change),
      rememberBackgroundModels: (change) => rememberBackgroundModels(change),
      rememberSpeakingPace: (change) => rememberSpeakingPace(change),
      rememberGearPreference: (change) => rememberGearPreference(change),
      readRememberedDefaults: () => readRememberedDefaults(),
      reserveSession: (sessionId) => sessionClaim.reserve(sessionId),
      withdrawSessionClaim: () => sessionClaim.withdraw(),
      setSessionPin: ({ sessionId, pinned, pack, chat }) =>
        sessionCatalog.setPin(sessionId, pinned, sessionTag(pack, chat, slot)),
      renameSession: ({ sessionId, title, pack, chat }) =>
        sessionCatalog.rename(sessionId, title, sessionTag(pack, chat, slot)),
      isSessionOccupied: (sessionId) => sessionClaim.isOccupied(sessionId),
    },
    sessionList: {
      refreshSessions: () => sessionCatalog.refresh(),
      listSessions: (pack, chat) => sessionCatalog.listChoices(sessionTag(pack, chat, slot)),
      listedIds: () => sessionCatalog.listedIds(),
    },
    releaseSessionClaim: () => sessionClaim.withdraw(),
  }
}

/**
 * セッションドライバを1つ起こす。
 * 疑似セッションの駆動なら fake driver（claude を起こさない。名指しした場面を最初のタブが繋がったら流す）、そうでなければ Agent SDK の駆動。
 */
function startDriver(options: {
  readonly seed: SessionLaunchSeed<CharacterPack>
  readonly context: WiringContext
  readonly workplace: SessionWorkplace
  readonly slot: SessionSlot
  readonly claudeConfigDir?: string
  readonly mountWorkflowPlugin: boolean
  readonly mountFigurePlugin: boolean
  readonly workflowTw: string
  readonly disallowedTools: readonly string[]
  readonly turnStepLimit: number
  readonly firstViewer: Promise<void>
  /** 印が付いたセッションのIDを受け取る口。 */
  readonly onSessionMarked: (sessionId: SessionId) => void
  /** Claude の題を書けたときに受け取る口。 */
  readonly onSessionTitled: (sessionId: SessionId, title: string) => void
  readonly onEvent: (event: SessionEvent) => void
  /** いまの様子の駆動の外の材料を読む口を作る（本物の駆動で仕事のときだけ作る）。 */
  readonly presentSceneSource: () => PresentSceneSource
  /** 握りつぶした失敗を診断ログへ書く口。 */
  readonly reportFailure: (place: SwallowedFailurePlace, error: unknown) => void
  /** 駆動が残した足跡のうち、そのまま書けるものを診断ログへ書く口。 */
  readonly appendDiagnostic: (entry: DiagnosticEntry) => void
}): SessionDriver {
  const { cwd, inheritedEnv } = options.workplace
  const { driver } = options.context
  switch (driver.kind) {
    case "fake":
      return hibernating(
        options,
        fakeLauncher({
          session: driver.session,
          scene: fakeSceneOf(driver.scenes, options.slot),
          sceneUntil: driver.sceneUntil,
          firstViewer: options.firstViewer,
          expressions: expressionNames(expressionChoices(options.seed.pack.definition)),
        }),
      )
    case "sdk":
      return hibernating(options, sdkLauncher(options, cwd, inheritedEnv))
    default:
      return driver satisfies never
  }
}

type Launcher = (
  start: SessionStart,
  settings: LaunchSettings,
  onEvent: (event: SessionEvent) => void,
) => AwakeDriver

/** 起こし方を休止のラッパーで包む。2つの駆動が同じ包みを通る。 */
function hibernating(options: Parameters<typeof startDriver>[0], launch: Launcher): SessionDriver {
  const { seed, context, onEvent } = options
  return createHibernatingDriver({
    launch,
    start: seed.start,
    begins: seed.begins,
    // 覚えた既定で起こす。起こしたあと帯から変えた値はそのセッション限りで、休止から起こすときだけ渡し直す。
    settings: {
      model: seed.sessionDefault.model,
      effort: seed.sessionDefault.effort,
      permissionMode: seed.sessionDefault.permissionMode,
    },
    onEvent,
    now: context.now,
    diagnose: options.appendDiagnostic,
  })
}

function sdkLauncher(
  options: Parameters<typeof startDriver>[0],
  cwd: string,
  inheritedEnv: SessionWorkplace["inheritedEnv"],
): Launcher {
  const { seed, context, onEvent } = options
  const memory = chatMemoryOf(seed.pack, context)
  const mode = sessionMode(
    seed,
    options.workplace,
    memory,
    onEvent,
    options.reportFailure,
    options.presentSceneSource,
  )
  const tag = sessionTag(seed.pack.name, seed.chat, options.slot)
  // 代の始めに1回だけ読む。休止から起こすたびに読み直すと、代の始めにだけ立つ `projectSettingsSkipped` と食い違う。
  const folderTrusted = isFolderTrusted({
    cwd,
    claudeConfigDir: options.claudeConfigDir,
    inheritedEnv,
  })
  // `resume` では最初の依頼の記録のシステムプロンプトが使われるので、休止から起こすときも組み直さない。
  const systemPromptAppend = takeSystemPromptAppend({
    persona: seed.pack.persona ?? "",
    appearance:
      seed.pack.definition === undefined
        ? ""
        : appearancePromptPart(seed.pack.dir, seed.pack.definition),
    mode: toSystemPromptMode(mode, memory.readRecent, memory.chatSummary.read, seed.start),
  })
  const userPlainWords = userPlainWordReader(context.driver)

  return (start, settings, onInnerEvent) =>
    startSdkDriver({
      cwd,
      folderTrusted,
      expressions: expressionChoices(seed.pack.definition),
      ...settings,
      systemPromptAppend,
      start,
      tag,
      onSessionMarked: options.onSessionMarked,
      onSessionTitled: options.onSessionTitled,
      mode,
      disallowedTools: options.disallowedTools,
      turnStepLimit: options.turnStepLimit,
      progressNudgeSilence: seed.speakingPace.progressNudge,
      inheritedEnv,
      claudeConfigDir: options.claudeConfigDir,
      mountWorkflowPlugin: options.mountWorkflowPlugin,
      mountFigurePlugin: options.mountFigurePlugin,
      workflowTw: options.workflowTw,
      userPlainWords,
      onEvent: onInnerEvent,
      now: context.now,
      diagnose: (diagnostic) => {
        switch (diagnostic.flow) {
          case "prompt-delay":
            options.appendDiagnostic(diagnostic)
            return
          case "tool-hook-duration":
            options.appendDiagnostic({ ...diagnostic, at: context.now() })
            return
          case "report-gate-block":
            options.appendDiagnostic({ flow: "report-gate-block", at: context.now() })
            return
          case "present-scene":
            options.appendDiagnostic({ ...diagnostic, at: context.now() })
            return
          case "swallowed-failure":
            options.reportFailure({ feature: "session", place: diagnostic.place }, diagnostic.error)
            return
          default:
            return diagnostic satisfies never
        }
      },
    })
}
