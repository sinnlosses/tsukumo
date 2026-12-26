// コマンドの受け手（`createCommandRouter`）のテストが共有する、偽のセッションと受け手の口。

import type { DispatchResult } from "../../src/server/core/command-receiver.ts"
import type { DiaryWriterSource } from "../../src/server/diary/core/diary-writer.ts"
import { createPromptImageShelf } from "../../src/server/session-driver/core/prompt-image-shelf.ts"
import type {
  SessionPinChange,
  SessionRename,
} from "../../src/server/session-driver/core/session/session-catalog.ts"
import type {
  CommandSession,
  SessionLaunchRequest,
} from "../../src/server/session/core/command-session-port.ts"
import type {
  RememberedDefaults,
  SessionCommandPorts,
} from "../../src/server/session/core/session-command.ts"
import type { DailyAchievement, DiaryDayRead } from "../../src/shared/achievement/achievement.ts"
import type { GeneratedCharacter } from "../../src/shared/character-pack/generated-character.ts"
import type {
  CharacterCreate,
  CharacterDelete,
  CharacterEdit,
} from "../../src/shared/contract/character-pack.ts"
import type { NoticeViewInput } from "../../src/shared/contract/host.ts"
import { BUILTIN_BACKGROUND_MODELS } from "../../src/shared/session/background-model.ts"
import { BUILTIN_GEAR_PREFERENCES } from "../../src/shared/session/gear-preference.ts"
import {
  BUILTIN_SESSION_DEFAULT,
  type SessionDefault,
} from "../../src/shared/session/session-default.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"
import { BUILTIN_SPEAKING_PACE } from "../../src/shared/session/speaking-pace.ts"
import { usageProposalKey } from "../../src/shared/usage/usage-proposal.ts"
import type { CommandRouterPorts } from "../../src/wiring/router.ts"
import { createCommandClient } from "./command-client.ts"
import { UNUSED_REPORT_ARCHIVE_PORTS } from "./report-archive.ts"
import { UNUSED_REPORT_EXPORT_PORTS } from "./report-export.ts"
import { createStubDriver, type StubDriver } from "./session-driver.ts"
import {
  CHARACTER_EVENT,
  ITEMS_EVENT,
  REFRESHED_CHARACTER_EVENT,
  requestEvent,
} from "./session-event.ts"
import { UNUSED_USER_PLAIN_WORD_PORTS } from "./user-plain-word.ts"

/** 立ち絵から生成できたときに口が返す欄の値（手で書いた架空のキャラクター）。 */
export const GENERATED_CHARACTER = {
  id: "fictional-3",
  name: "架空の3号",
  tagline: "架空の3号の一言",
  accent: "#b8c7ff",
  chatAccent: "#eaa77a",
  persona: "# 架空の3号\n\n架空の人格。",
} satisfies GeneratedCharacter

/** 振り返りの書き手を気にしないテストに渡す出どころ（起こさない）。 */
export const NO_DIARY_WRITER: DiaryWriterSource = { kind: "dont-write" }

/** 成果だけを返すテストは、終えたタスクを1分刻みの時刻つきの材料に写して渡す。材料を指定するなら `DiaryDayRead` を返す。 */
type ReadDayFixture = (date: string) => Promise<DailyAchievement | DiaryDayRead | undefined>

function asDiaryDayRead(read?: DailyAchievement | DiaryDayRead): DiaryDayRead | undefined {
  if (read === undefined || "achievement" in read) {
    return read
  }
  if (read.kind !== "known") {
    return { achievement: read, materialTasks: [] }
  }
  return {
    achievement: read,
    materialTasks: read.doneTasks.map((task, index) => ({
      id: task.id,
      summary: task.summary,
      closedAtEpochMilliseconds: index * 60_000,
      dropped: false,
      fromDraft: false,
      closedAtLabel: `09:${String(index % 60).padStart(2, "0")}`,
    })),
  }
}

export const REQUEST_EVENT = requestEvent()
export const CHAT_MODE_EVENT = { kind: "chat-mode-changed", chat: true } satisfies SessionEvent

export function createFakeSession(
  stub: StubDriver = createStubDriver(),
  restartResult: DispatchResult = { kind: "ok" },
): FakeSession {
  const emitted: SessionEvent[] = []
  const restarts: SessionLaunchRequest[] = []
  const diaryAbort = new AbortController()
  let state: SessionState = INITIAL_SESSION_STATE
  const observe = (event: SessionEvent): void => {
    state = applySessionEvent(state, event, NOW)
  }
  return {
    session: {
      state: () => state,
      modeSession: () => ({ kind: "none" }),
      driver: () => Promise.resolve(stub.driver),
      restart: (request) => {
        restarts.push(request)
        return Promise.resolve(restartResult)
      },
      generation: () => ({
        emit: (event) => {
          emitted.push(event)
          observe(event)
        },
        diarySignal: diaryAbort.signal,
      }),
    },
    stub,
    emitted,
    restarts,
    diarySignal: diaryAbort.signal,
    observe,
  }
}

/** 呼ばれた口と引数を登録する受け手の口。書き込みの結果は `writeResult` で決める。 */
export function createRecordingPorts(
  writeResult: "written" | "rejected",
  readAchievementDay: ReadDayFixture,
  diary: DiaryWriterSource,
) {
  const edits: CharacterEdit[] = []
  const creates: CharacterCreate[] = []
  const deletes: CharacterDelete[] = []
  const generations: string[] = []
  const itemCalls: string[] = []
  const remembered: Partial<SessionDefault>[] = []
  const forgottenLines: string[] = []
  const openedFiles: string[] = []
  const viewNotices: NoticeViewInput["notice"][] = []
  /** 別のウィンドウが占有ファイルに書いていることにするセッションのID。 */
  const occupiedElsewhere = new Set<string>()
  const reserved: string[] = []
  let withdrawCount = 0
  /** ピンの口へ頼まれたこと（頼まれた順）と、口が返す結果。 */
  const pinRequests: Parameters<SessionCommandPorts["setSessionPin"]>[0][] = []
  let pinChange: SessionPinChange = { kind: "changed", choices: [] }
  /** 題の口へ頼まれたこと（頼まれた順）と、口が返す結果。 */
  const renameRequests: Parameters<SessionCommandPorts["renameSession"]>[0][] = []
  let rename: SessionRename = { kind: "renamed", choices: [] }
  /** 覚えた3組の読みの口が返す値（別の部屋が書いた `state.json` の代役）。 */
  let rememberedDefaults: RememberedDefaults = {
    sessionDefault: BUILTIN_SESSION_DEFAULT,
    backgroundModels: BUILTIN_BACKGROUND_MODELS,
    speakingPace: BUILTIN_SPEAKING_PACE,
  }
  /** 見直しの走りへの頼み（頼まれた順）。走りは止められるまで「走っている」ままにする。 */
  const usageReviewCalls: string[] = []
  let usageReviewRunning = false
  const runUsageReview = (call: string, onEvent: (event: SessionEvent) => void): boolean => {
    usageReviewCalls.push(call)
    if (usageReviewRunning) {
      return false
    }
    usageReviewRunning = true
    onEvent({ kind: "usage-review-started" })
    return true
  }
  const written = (): SessionEvent | undefined =>
    writeResult === "written" ? CHARACTER_EVENT : undefined
  const remembers = (event: SessionEvent): SessionEvent | undefined =>
    writeResult === "written" ? event : undefined
  const ports: CommandRouterPorts = {
    session: {
      promptImageShelf: createPromptImageShelf(() => crypto.randomUUID()),
      rememberSessionDefault: (change) => {
        remembered.push(change)
        return remembers({
          kind: "session-default-changed",
          sessionDefault: { ...BUILTIN_SESSION_DEFAULT, ...change },
        })
      },
      rememberBackgroundModels: (change) =>
        remembers({
          kind: "background-models-changed",
          backgroundModels: { ...BUILTIN_BACKGROUND_MODELS, ...change },
        }),
      rememberSpeakingPace: (change) =>
        remembers({
          kind: "speaking-pace-changed",
          speakingPace: { ...BUILTIN_SPEAKING_PACE, ...change },
          scope: "remembered",
        }),
      rememberGearPreference: (change) =>
        remembers({
          kind: "gear-preferences-changed",
          gearPreferences: { ...BUILTIN_GEAR_PREFERENCES, [change.field]: change.value },
        }),
      readRememberedDefaults: () => rememberedDefaults,
      readAchievementDay: async (date) => asDiaryDayRead(await readAchievementDay(date)),
      diary,
      reserveSession: (sessionId) => {
        reserved.push(sessionId)
        return Promise.resolve(occupiedElsewhere.has(sessionId) ? "occupied" : "reserved")
      },
      withdrawSessionClaim: () => {
        withdrawCount += 1
      },
      setSessionPin: (request) => {
        pinRequests.push(request)
        return Promise.resolve(pinChange)
      },
      renameSession: (request) => {
        renameRequests.push(request)
        return Promise.resolve(rename)
      },
      isSessionOccupied: (sessionId) => Promise.resolve(occupiedElsewhere.has(sessionId)),
    },
    characterPack: {
      editCharacter: (edit) => {
        edits.push(edit)
        return Promise.resolve(written())
      },
      createCharacter: (create) => {
        creates.push(create)
        return Promise.resolve(written())
      },
      deleteCharacter: (remove) => {
        deletes.push(remove)
        return Promise.resolve(written())
      },
      refreshCharacters: () => Promise.resolve(REFRESHED_CHARACTER_EVENT),
      generateFromPortrait: (portrait) => {
        generations.push(portrait)
        return Promise.resolve(
          writeResult === "written"
            ? { kind: "generated", character: GENERATED_CHARACTER }
            : { kind: "failed" },
        )
      },
    },
    item: {
      addItem: (input) => {
        itemCalls.push(`add:${input.name}`)
        return Promise.resolve(writeResult === "written" ? ITEMS_EVENT : undefined)
      },
      removeItem: ({ id }) => {
        itemCalls.push(`remove:${id}`)
        return Promise.resolve(writeResult === "written" ? ITEMS_EVENT : undefined)
      },
      setSeat: ({ pack, seat, id }) => {
        itemCalls.push(`setSeat:${pack}:${seat}:${id}`)
        return Promise.resolve(writeResult === "written" ? ITEMS_EVENT : undefined)
      },
      clearSeat: ({ pack, seat }) => {
        itemCalls.push(`clearSeat:${pack}:${seat}`)
        return Promise.resolve(writeResult === "written" ? ITEMS_EVENT : undefined)
      },
    },
    chat: {
      forgetRememberedLine: (line) => {
        forgottenLines.push(line)
        return Promise.resolve(writeResult === "written" ? REMEMBERED_LINES_EVENT : undefined)
      },
    },
    usageReview: {
      dismissUsageProposal: (dismiss) => ({
        kind: "usage-proposal-dismissed",
        key: usageProposalKey(dismiss),
      }),
      adoptUsageProposal: ({ proposal }) => ({
        kind: "usage-proposal-adopted",
        key: usageProposalKey(proposal),
        recorded: true,
      }),
      runner: {
        startReview: (model, onEvent) => runUsageReview(`start:${model}`, onEvent),
        runProposal: (proposal, model, _days, onEvent) =>
          runUsageReview(`runProposal:${usageProposalKey(proposal)}:${model}`, onEvent),
        interrupt: () => {
          usageReviewCalls.push("interrupt")
          usageReviewRunning = false
        },
      },
    },
    host: {
      openFile: (path) => {
        openedFiles.push(path)
        return Promise.resolve(writeResult === "written")
      },
      noticeView: (notice) => {
        viewNotices.push(notice)
        return Promise.resolve(writeResult === "written")
      },
    },
    reportExport: UNUSED_REPORT_EXPORT_PORTS,
    reportArchive: UNUSED_REPORT_ARCHIVE_PORTS,
    userPlainWord: UNUSED_USER_PLAIN_WORD_PORTS,
    workflowSetting: {
      changeWorkflowSetting: () => Promise.reject(new Error("ワークフローの設定は使わない")),
    },
    diagnostic: { reportBrowserError: () => {}, reportRecommendationPressed: () => {} },
    experienceMetric: { recordSplit: () => {} },
  }
  return {
    ports,
    edits,
    creates,
    deletes,
    generations,
    itemCalls,
    remembered,
    forgottenLines,
    openedFiles,
    viewNotices,
    occupiedElsewhere,
    reserved,
    withdrawCount: () => withdrawCount,
    pinRequests,
    answerPinWith: (change: SessionPinChange) => {
      pinChange = change
    },
    renameRequests,
    answerRenameWith: (result: SessionRename) => {
      rename = result
    },
    answerRememberedDefaultsWith: (read: RememberedDefaults) => {
      rememberedDefaults = read
    },
    usageReviewCalls,
  }
}

export function startRouter(
  writeResult: "written" | "rejected" = "written",
  readAchievementDay: ReadDayFixture = () => Promise.resolve(undefined),
  diary: DiaryWriterSource = NO_DIARY_WRITER,
) {
  const fake = createFakeSession()
  const recorded = createRecordingPorts(writeResult, readAchievementDay, diary)
  return { ...fake, ...recorded, commands: createCommandClient(recorded.ports, fake.session) }
}

/** 偽のセッションがイベントを畳むときの時刻。 */
const NOW = 1_000

/** 覚えたことを1行消したあとに流し直す `remembered-lines-changed`（作り物の1行）。 */
const REMEMBERED_LINES_EVENT: SessionEvent = {
  kind: "remembered-lines-changed",
  lines: ["架空の残った1行"],
}

/**
 * 受け手に見せるセッションの口の代役。
 * 姿は本物の reducer で畳むので、受け手が流したイベントも `observe` で届けたイベントも、断る条件の判定に効く。
 * 起こし直しは頼まれた要求を覚えるだけで、代は変えない。
 */
type FakeSession = {
  readonly session: CommandSession
  readonly stub: StubDriver
  /** 受け手が流したイベント（流した順）。 */
  readonly emitted: readonly SessionEvent[]
  /** 頼まれた起こし直しの要求（頼まれた順）。 */
  readonly restarts: readonly SessionLaunchRequest[]
  readonly diarySignal: AbortSignal
  /** 駆動から届いたことにして、イベントを姿に畳む。 */
  readonly observe: (event: SessionEvent) => void
}
