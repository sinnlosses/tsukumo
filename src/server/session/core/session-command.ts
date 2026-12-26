// `session` 自身が受けるコマンドの表。手続き（`sessionProcedure`）がここの行へ委ねる。
// 断る条件は契約 `sessionContract` の `meta` にあり、ここでは見ない。

import { isDeepEqual } from "remeda"

import type { CharacterPackName } from "../../../shared/character-pack/character.ts"
import type { CommandInputs } from "../../../shared/command.ts"
import type { PromptRouting, sessionContract } from "../../../shared/contract/session.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import {
  FRAME_ERROR_REASON,
  SESSION_PIN_REFUSAL_REASON,
} from "../../../shared/frame-error-reason.ts"
import type { ReactionLine } from "../../../shared/recommendation/reaction.ts"
import { isWelcomeGreetingLine } from "../../../shared/recommendation/welcome-greeting.ts"
import type { BackgroundModels } from "../../../shared/session/background-model.ts"
import { restartRefused } from "../../../shared/session/conversation-moment.ts"
import type { GearPreferenceChange } from "../../../shared/session/gear-preference.ts"
import { userSessionTitle } from "../../../shared/session/session-choice.ts"
import {
  BUILTIN_SESSION_DEFAULT,
  type SessionDefault,
} from "../../../shared/session/session-default.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import { isWelcomeGreetingRecorded } from "../../../shared/session/session-fold.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionState } from "../../../shared/session/session-state.ts"
import { greetingOnShow } from "../../../shared/session/shown-reaction.ts"
import type { SpeakingPace } from "../../../shared/session/speaking-pace.ts"
import type { DispatchResult } from "../../core/command-receiver.ts"
import { buildDiaryWriteRequest, type ReadAchievementDay } from "../../diary/core/diary-request.ts"
import type { DiaryWriterSource } from "../../diary/core/diary-writer.ts"
import type { PromptImageShelf } from "../../session-driver/core/prompt-image-shelf.ts"
import type { PromptOpening, SessionDriver } from "../../session-driver/core/session-driver.ts"
import type {
  SessionPinChange,
  SessionRename,
} from "../../session-driver/core/session/session-catalog.ts"
import type { SessionReservation } from "../../session-driver/core/session/session-claim.ts"
import type { CommandSession } from "./command-session-port.ts"
import type { CommandReceiver, SessionReceiver } from "./command-session.ts"
import { ACCEPTED, askDriver, declined, nudge } from "./driver-command.ts"
import { isReadableSession } from "./session-driver-read.ts"

export type SessionCommandPorts = {
  /** 依頼に添えた画像の原寸の格納先（`prompt` を受けたときに置く。捨てるのはセッションの管理側）。 */
  readonly promptImageShelf: PromptImageShelf
  /**
   * 新しいセッションの既定（モデル・effort・許可モード・図の既定・本文の組み方）のうち変えた欄だけを覚え、書いたあと読み直した組を運ぶ `session-default-changed` イベントを返す。
   * いま動いているセッションには効かない（効くのは次に起こすときから）。
   * 覚えられなかった（状態ファイルが読めない・書けない）ときは投げずに undefined を返す。
   */
  readonly rememberSessionDefault: (change: Partial<SessionDefault>) => SessionEvent | undefined
  /**
   * 裏方のモデルのうち変えた役だけを覚え、読み直した組を運ぶ `background-models-changed` イベントを返す。
   * いま走っている問い合わせには効かない（効くのは次に起こす問い合わせから）。
   * 覚えられなかったときは undefined（{@link SessionCommandPorts.rememberSessionDefault} と同じ）。
   */
  readonly rememberBackgroundModels: (change: Partial<BackgroundModels>) => SessionEvent | undefined
  /**
   * 話しかける間合いのうち変えた欄だけを覚え、読み直した組を運ぶ `speaking-pace-changed`（`remembered`）を返す。
   * いま動いているセッションの時刻は変えない（効くのは次に起こすセッションから）。
   * 覚えられなかったときは undefined（{@link SessionCommandPorts.rememberSessionDefault} と同じ）。
   */
  readonly rememberSpeakingPace: (change: Partial<SpeakingPace>) => SessionEvent | undefined
  /**
   * 歯車の見た目と演出の設定を1欄だけ覚え、書いたあと読み直した6欄を運ぶ `gear-preferences-changed` を返す。
   * 覚えられなかったときは undefined（{@link SessionCommandPorts.rememberSessionDefault} と同じ）。
   */
  readonly rememberGearPreference: (change: GearPreferenceChange) => SessionEvent | undefined
  /** 覚えた3組（新しいセッションの既定・裏方のモデル・話しかける間合い）を1回の読みで読む。起こすときと同じ読みで、読めない欄は同梱の既定に畳む。 */
  readonly readRememberedDefaults: () => RememberedDefaults
  /**
   * 成果の日記書きを受けたときに、その日の成果を数え直す口。
   * 画面が出している手続き `achievement.day` と同じ数え方を使う。
   * `main` が読めない・`git` の呼び出しが失敗したときは undefined。
   */
  readonly readAchievementDay: ReadAchievementDay
  /** 成果の日記書きの書き手の出どころ（`DiaryWriterSource`）。疑似セッションでは `dont-write`。 */
  readonly diary: DiaryWriterSource
  /** 選んだセッションのIDを占有ファイルに書いてから、別のウィンドウが使っていないかを確かめる（`SessionClaim.reserve`）。 */
  readonly reserveSession: (sessionId: SessionId) => Promise<SessionReservation>
  /** 占有ファイルを消す（起こし直しに失敗したとき）。 */
  readonly withdrawSessionClaim: () => void
  /** そのパック・モードの一覧のセッションにピンを挿すか外す（`SessionCatalog.setPin`）。 */
  readonly setSessionPin: (request: {
    readonly sessionId: SessionId
    readonly pinned: boolean
    readonly pack: CharacterPackName
    readonly chat: boolean
  }) => Promise<SessionPinChange>
  /** そのパック・モードの一覧のセッションに題を書き、引き直した一覧を返す（`SessionCatalog.rename`）。 */
  readonly renameSession: (request: {
    readonly sessionId: SessionId
    readonly title: string
    readonly pack: CharacterPackName
    readonly chat: boolean
  }) => Promise<SessionRename>
  /** 別のウィンドウがそのセッションを使っているか（`SessionClaim.isOccupied`）。 */
  readonly isSessionOccupied: (sessionId: SessionId) => Promise<boolean>
}

/** 覚えた3組。 */
export type RememberedDefaults = {
  readonly sessionDefault: SessionDefault
  readonly backgroundModels: BackgroundModels
  readonly speakingPace: SpeakingPace
}

/** `session` が受けるコマンドの表（契約 `sessionContract` の手続きごとに1行）。 */
export type SessionCommandTable = {
  readonly [K in keyof typeof sessionContract]: CommandReceiver<SessionCommandInputs[K]>
}

type SessionCommandInputs = CommandInputs<typeof sessionContract>

/** `session` が受けるコマンドの表。 */
export function sessionCommands(ports: SessionCommandPorts): SessionCommandTable {
  // 駆動へそのまま渡す5種は、駆動の口を1つ呼ぶだけ（待ち方と畳み方は `askDriver`）。
  return {
    // 原寸は駆動へ渡す前に棚へ置く（id は `request` / `aside` のイベントに載って記録へ入る）。
    // 駆動が投げてイベントが流れなかったときの原寸は記録に載らないまま残るが、棚の上限で古いほうから押し出される。
    prompt: {
      kind: "session",
      receive: (input, session) =>
        askDriver(session.driver(), (started) => {
          if (started.ended()) {
            return { kind: "invalid", reason: FRAME_ERROR_REASON.sessionEnded }
          }
          started.prompt(
            {
              text: input.text,
              images: ports.promptImageShelf.shelve(input.images),
              documents: input.documents,
              ...(input.pastes !== undefined && { pastes: input.pastes }),
            },
            promptOpening(input.routing, session.state()),
            input.routing === "ask" ? input.target : undefined,
          )
          return ACCEPTED
        }),
    },
    interrupt: toDriver(async (started) => {
      await started.interrupt()
      return ACCEPTED
    }),
    answer: toDriver((started, input) =>
      started.answer(input.id, input.answer)
        ? ACCEPTED
        : { kind: "invalid", reason: FRAME_ERROR_REASON.unresolvedAnswer },
    ),
    setModel: toDriver(async (started, input) => {
      await started.setModel(input.model)
      return ACCEPTED
    }),
    setEffort: toDriver(async (started, input) => {
      await started.setEffort(input.effort)
      return ACCEPTED
    }),
    setPermissionMode: toDriver(async (started, input) => {
      await started.setPermissionMode(input.mode)
      return ACCEPTED
    }),
    // 雑談のときだけ（断る条件は契約の `meta`）。文面は core が持つので駆動へそのまま渡さない（`nudge`）。
    nudge: {
      kind: "session",
      receive: (_input, session) => nudge(session.driver()),
    },
    recordWelcomeGreeting: {
      kind: "session",
      receive: (input, session) => recordWelcomeGreeting(input, session),
    },
    // 雑談かどうかは切り替えをまたいで保つ（パックを変えただけで仕事へ戻らない）。
    // 画面から名前が届いた唯一の口なので、ここで選んだパックだけが次の起動の初期値になる。
    switchCharacter: {
      kind: "session",
      receive: (input, session) =>
        session.restart({
          selection: { by: "name", name: input.name },
          chat: session.state().chatMode,
          resume: { by: "new" },
        }),
    },
    // いま出しているパックのまま起こし直す（雑談に入るとキャラクターが変わる、とは決めていない）。
    // 名前では渡さない。渡すと「画面から選ばれた名前」と区別がつかず、モードを切り替えただけで覚えた値が書き換わる。
    // 戻す先のモードの直前のセッションが分かり、使用中でなければその続きから起こす。
    setChatMode: {
      kind: "session",
      receive: async (input, session) => {
        const target = session.modeSession(input.chat)
        if (
          input.chat === session.state().chatMode ||
          target.kind === "none" ||
          (await ports.reserveSession(target.sessionId)) === "occupied"
        ) {
          return session.restart({
            selection: { by: "current" },
            chat: input.chat,
            resume: { by: "new" },
          })
        }
        const result = await session.restart({
          selection: { by: "current" },
          chat: input.chat,
          resume: { by: "id", sessionId: target.sessionId },
        })
        if (result.kind !== "ok") {
          ports.withdrawSessionClaim()
        }
        return result
      },
    },
    // キャラクターもモードもいま出しているまま（変わるのは、どの transcript の続きから始めるかだけ）。
    // 一覧は同じパック・同じモードのものしか出していないので、選んだ先で相手が入れ替わることもない。
    switchSession: {
      kind: "session",
      receive: async (input, session) => {
        const { sessionId } = input
        if ((await ports.reserveSession(sessionId)) === "occupied") {
          return declined(FRAME_ERROR_REASON.sessionOccupied)
        }
        const result = await session.restart({
          selection: { by: "current" },
          chat: session.state().chatMode,
          resume: { by: "id", sessionId },
        })
        if (result.kind !== "ok") {
          ports.withdrawSessionClaim()
        }
        return result
      },
    },
    // キャラクターもモードもいま出しているまま、続きを探さずに新規で起こす。
    startNewSession: {
      kind: "session",
      receive: (_input, session) =>
        session.restart({
          selection: { by: "current" },
          chat: session.state().chatMode,
          resume: { by: "new" },
        }),
    },
    setSessionPin: {
      kind: "session",
      receive: (input, session) => setSessionPin(input, session, ports),
    },
    renameSession: {
      kind: "session",
      receive: (input, session) => renameSession(input, session, ports),
    },
    // 会話のターン中・答え待ちでも受けるので `meta` では断らない。断るかどうかは受け手の中で見る。
    reflectAchievement: {
      kind: "session",
      receive: (input, session) => reflectAchievement(input.date, session, ports),
    },
    // 起こし直さない（次に起こすときから効く値なので、いまの会話には触らない）。
    // 書いて、覚えた値を画面へ流すだけ。
    setSessionDefault: {
      kind: "write",
      receive: (input) => ports.rememberSessionDefault(input),
      failure: FRAME_ERROR_REASON.sessionDefaultFailed,
    },
    // 新しいセッションの既定と同じく、起こし直さず、覚えた値を画面へ流すだけ。
    setBackgroundModels: {
      kind: "write",
      receive: (input) => ports.rememberBackgroundModels(input),
      failure: FRAME_ERROR_REASON.backgroundModelsFailed,
    },
    setSpeakingPace: {
      kind: "write",
      receive: (input) => ports.rememberSpeakingPace(input),
      failure: FRAME_ERROR_REASON.speakingPaceFailed,
    },
    // セッションを起こさないキャラクター画面からも同じページの口で届く。起こし直さず、覚えた値を画面へ流すだけ。
    setGearPreference: {
      kind: "write",
      receive: (input) => ports.rememberGearPreference(input),
      failure: FRAME_ERROR_REASON.gearPreferenceFailed,
    },
    refreshRememberedDefaults: {
      kind: "session",
      receive: (_input, session) => refreshRememberedDefaults(session, ports),
    },
  }
}

/**
 * 覚えた3組を読み直し、状態と違う組だけを流す。同じ組は流さないので、何度届いても同じ状態に収まる。
 * 別の部屋が同じ `state.json` に書いた値を、設定の画面の表示と次に起こす値にそろえる。
 */
function refreshRememberedDefaults(
  session: CommandSession,
  ports: SessionCommandPorts,
): Promise<DispatchResult> {
  const read = ports.readRememberedDefaults()
  const state = session.state()
  const generation = session.generation()
  if (!isDeepEqual(read.sessionDefault, state.sessionDefault)) {
    generation.emit({ kind: "session-default-changed", sessionDefault: read.sessionDefault })
  }
  if (!isDeepEqual(read.backgroundModels, state.backgroundModels)) {
    generation.emit({ kind: "background-models-changed", backgroundModels: read.backgroundModels })
  }
  if (!isDeepEqual(read.speakingPace, state.speakingPace.remembered)) {
    generation.emit({
      kind: "speaking-pace-changed",
      speakingPace: read.speakingPace,
      scope: "remembered",
    })
  }
  return Promise.resolve(ACCEPTED)
}

function promptOpening(routing: PromptRouting | "ask", state: SessionState): PromptOpening {
  if (state.chatMode) {
    return "request"
  }
  if (routing === "ask") {
    return "aside"
  }
  return routing === "aside-while-working" &&
    (state.turn.kind === "running" || state.backgroundTasks.length > 0)
    ? "aside"
    : "request"
}

/** 表示した迎えの挨拶を、いまの挨拶から組める文で、記録の文と違うときだけ `welcome-greeting-shown` で流す。 */
function recordWelcomeGreeting(
  line: ReactionLine,
  session: CommandSession,
): Promise<DispatchResult> {
  const state = session.state()
  const onShow = greetingOnShow(state)
  if (onShow.kind !== "shown" || !isWelcomeGreetingLine(onShow.greeting, line)) {
    return declined(FRAME_ERROR_REASON.welcomeGreetingNotShown)
  }
  if (isWelcomeGreetingRecorded(state, line)) {
    return Promise.resolve(ACCEPTED)
  }
  session.generation().emit({
    kind: "welcome-greeting-shown",
    line: { text: line.text, expression: line.expression },
  })
  return Promise.resolve(ACCEPTED)
}

/**
 * ピンを挿すか外し、通ったら引き直した一覧を `sessions-changed` で流し直す。
 * いまのセッションは動かさないので `current` を持たせない。
 * パックがまだ届いていない間は一覧も流れていないので、一覧に無いものとして断る。
 */
async function setSessionPin(
  input: SessionCommandInputs["setSessionPin"],
  session: CommandSession,
  ports: SessionCommandPorts,
): Promise<DispatchResult> {
  const state = session.state()
  if (state.character === undefined) {
    return declined(FRAME_ERROR_REASON.sessionPinUnlisted)
  }
  // 待つ間に起こし直しても、流すのは頼まれたときの代にする（閉じた代の `emit` は黙って捨てる）。
  const generation = session.generation()
  const change = await ports.setSessionPin({
    sessionId: input.sessionId,
    pinned: input.pinned,
    pack: state.character.pack,
    chat: state.chatMode,
  })
  if (change.kind === "refused") {
    return declined(SESSION_PIN_REFUSAL_REASON[change.reason])
  }
  generation.emit({ kind: "sessions-changed", sessions: change.choices })
  return ACCEPTED
}

/**
 * 利用者が打った題を書き、書けたら引き直した一覧を `sessions-changed` で流し直す（`current` は持たせない）。
 * 断るのは、題が通らない・一覧に無い・ターン中か委譲中のいまのセッション・別のウィンドウで使用中のとき。
 * いまのセッションに付けたら、そのあとの Claude の題で上書きしないよう駆動に伝える。
 */
async function renameSession(
  input: SessionCommandInputs["renameSession"],
  session: CommandSession,
  ports: SessionCommandPorts,
): Promise<DispatchResult> {
  const { sessionId } = input
  const title = userSessionTitle(input.title)
  if (title.kind === "invalid") {
    return declined(FRAME_ERROR_REASON.sessionTitleInvalid)
  }
  const state = session.state()
  if (state.character === undefined || !isReadableSession(state, sessionId)) {
    return declined(FRAME_ERROR_REASON.sessionTitleUnlisted)
  }
  const generation = session.generation()
  const current = state.session.kind !== "starting" && state.session.sessionId === sessionId
  const driver = current ? session.driver() : undefined
  const busy = current ? restartRefused(state) : await ports.isSessionOccupied(sessionId)
  if (busy) {
    return declined(FRAME_ERROR_REASON.sessionTitleBusy)
  }
  const renamed = await ports.renameSession({
    sessionId,
    title: title.title,
    pack: state.character.pack,
    chat: state.chatMode,
  })
  if (renamed.kind === "failed") {
    return { kind: "failed", reason: FRAME_ERROR_REASON.sessionTitleWriteFailed }
  }
  const noted =
    driver === undefined
      ? ACCEPTED
      : await askDriver(driver, (started) => {
          started.noteUserTitle()
          return ACCEPTED
        })
  generation.emit({ kind: "sessions-changed", sessions: renamed.choices })
  return noted
}

/** 駆動へ1件頼む行（駆動が起き上がるのを待ってから `ask` を呼ぶ）。 */
function toDriver<C>(
  ask: (started: SessionDriver, input: C) => DispatchResult | Promise<DispatchResult>,
): SessionReceiver<C> {
  return {
    kind: "session",
    receive: (input, session) => askDriver(session.driver(), (started) => ask(started, input)),
  }
}

/**
 * 成果の日記書き（`reflectAchievement`）。
 * 断るのは日記を書いている最中（`state.diaryWriting.kind === "writing"`）と、その日の成果が読めない・空の日のときだけ。
 * 通れば `diary-requested` を流し、代の持ち物の書き手に1回ぶんを渡す。
 * 会話の `SessionDriver` は通らない（書き手は会話とは別の使い捨ての問い合わせ）。
 */
async function reflectAchievement(
  date: DateKey,
  session: CommandSession,
  ports: SessionCommandPorts,
): Promise<DispatchResult> {
  if (session.state().diaryWriting.kind === "writing") {
    return declined(FRAME_ERROR_REASON.achievementReflectionWriting)
  }

  // いまの代を1つに固定する。
  // 数え直しを待つ間に起こし直しても、この振り返りは始めたときの代のまま進める（起こし直した代のイベントに混ざらない。`emit` は代が閉じたら黙って捨てる）。
  const generation = session.generation()

  const built = await buildDiaryWriteRequest(
    date,
    session.state().model ?? BUILTIN_SESSION_DEFAULT.model,
    ports.readAchievementDay,
  )
  if (built.kind === "unavailable") {
    return declined(FRAME_ERROR_REASON.achievementReflectionUnavailable)
  }

  generation.emit({ kind: "diary-requested", date })

  if (ports.diary.kind === "dont-write") {
    // 疑似セッション: claude を起こさず、`diary-requested` のすぐ後に `diary-failed` を流す。
    generation.emit({ kind: "diary-failed", date })
    return { kind: "ok" }
  }

  // 待たない（書き手は自分でイベントを流し終える。`reflectAchievement` はここで返す）。
  void ports.diary.write(built.request, generation.emit, generation.diarySignal)
  return { kind: "ok" }
}
