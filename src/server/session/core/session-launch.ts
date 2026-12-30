// セッションを起こす一続き。
// パックを決めて続きのセッションを探し、駆動を起こし、復元した履歴と `character-changed` を流すまでの順序を持つ。
// 起動時も起こし直しも、この1つを通る。
//
// 画面を初期状態に戻すかどうかは持たない（起こし直しだけの判断なので、起こし直す側が持つ）。ここは「どちらから来ても同じ順序」だけ。
//
// 外の世界（パックの読み込み・覚えた値・claude の transcript）には触らず、すべて渡された関数（`SessionLaunchPorts`）越しに頼む。

import { swallowedFailureFootprint } from "../../../shared/diagnostic/swallowed-failure.ts"
import type { BackgroundModels } from "../../../shared/session/background-model.ts"
import type { GearPreferences } from "../../../shared/session/gear-preference.ts"
import type { SessionChoice } from "../../../shared/session/session-choice.ts"
import type { SessionDefault } from "../../../shared/session/session-default.ts"
import type { RestoredEvent, SessionEvent } from "../../../shared/session/session-event.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SpeakingPace } from "../../../shared/session/speaking-pace.ts"
import type {
  CharacterSelection,
  NamedCharacterPack,
} from "../../character-pack/core/character-selection.ts"
import type { DiagnosticLog } from "../../diagnostic/core/diagnostic.ts"
import type { DriverBeginning } from "../../session-driver/core/hibernation.ts"
import type { SessionDriver, SessionStart } from "../../session-driver/core/session-driver.ts"
import type {
  SessionCatalogRefresh,
  SessionMarkNote,
} from "../../session-driver/core/session/session-catalog.ts"
import type { SessionLaunchRequest, SessionResume } from "./command-session-port.ts"
import type { EventReception } from "./session-manager-port.ts"

/** これから起こす駆動の種。 */
export type SessionLaunchSeed<Pack extends NamedCharacterPack> = {
  readonly pack: Pack
  readonly start: SessionStart
  /** レジストリから戻した件だけが `dormant`。 */
  readonly begins: DriverBeginning
  /**
   * 雑談モードで起こすか。
   * `systemPrompt` はセッションを起こすときに固定されるので、レポートの記法を外すにはここで決まっている必要がある。
   */
  readonly chat: boolean
  /**
   * このセッションを起こす既定（モデル・effort・許可モード）。
   * 読むのは起こすたびに1回（{@link SessionLaunchPorts.readSessionDefault}）で、同じ値が画面へ流す `session-default-changed` にも渡る（画面に出る既定と、実際に起こした既定がずれない）。
   */
  readonly sessionDefault: SessionDefault
  /** 起こすときに読んだ話しかける間合い。同じ値が `speaking-pace-changed`（`launch`）にも渡る。 */
  readonly speakingPace: SpeakingPace
}

/** 一続きの中で外の世界に頼むこと。 */
export type SessionLaunchPorts<Pack extends NamedCharacterPack> = {
  /**
   * これから起こすパックを決める。ここは選び方をそのまま渡すだけ。
   * 知らない名前が既定へ落ちるのも呼ばれた側（`selectCharacterPack`）の仕事。
   */
  readonly choosePack: (selection: CharacterSelection) => Pack
  /** 画面から選んだパックを覚える（次の起動の初期値になる）。 */
  readonly rememberPack: (pack: Pack) => void
  /**
   * 覚えた「新しいセッションの既定」を読む。
   * 覚えた値が無い・読めないときは同梱の既定へ畳んだあとの値が返るので、ここから先に「無い」は出ない。
   */
  readonly readSessionDefault: () => SessionDefault
  /** 覚えた「裏方のモデル」を読む。役ごとに同梱の既定へ畳んだあとの値が返る。 */
  readonly readBackgroundModels: () => BackgroundModels
  /** 覚えた「話しかける間合い」を読む。欄ごとに同梱の既定へ畳んだあとの値が返る。 */
  readonly readSpeakingPace: () => SpeakingPace
  /** 覚えた「歯車の見た目と演出の設定」を読む。欄ごとに同梱の既定へ畳んだあとの値が返る。 */
  readonly readGearPreferences: () => GearPreferences
  /** いま出しているパックを画面へ流す形（立ち絵の URL・選択肢・画面から変えられるか）。 */
  readonly characterEvent: (pack: Pack) => SessionEvent
  /** いまのアイテムの一覧と全パックの席を流す形（`items-changed`）。起こすたびに読み直す。 */
  readonly itemsEvent: () => SessionEvent
  /**
   * そのパックのあらすじの写しから、最近の話題の見出しを読む（写しがまだ無い・取り出せないときは空）。
   * 雑談で起こすときだけ呼ばれる。
   */
  readonly readChatTopics: (pack: Pack) => readonly string[]
  /**
   * そのパックの「覚えたこと」（`persona.md` の `## 覚えたこと`）の一覧を読む（節が無い・読めないときは空）。
   * 雑談で起こすときだけ呼ばれる。
   */
  readonly readRememberedLines: (pack: Pack) => readonly string[]
  /**
   * 駆動を1つ起こす（本物か偽物かはここが選ぶ）。
   * `restored` は、その代で組み直して流し終えた履歴で解ける（新規で起こした・読めなかったときは空）。
   * `onSessionMarked` は、その代のセッションに印が付くたびに駆動が呼ぶ。
   * `onSessionTitled` は、Claude の題を書けるたびに駆動が呼ぶ。
   */
  readonly startDriver: (
    seed: SessionLaunchSeed<Pack>,
    onEvent: (event: SessionEvent) => EventReception,
    restored: Promise<readonly RestoredEvent[]>,
    onSessionMarked: (sessionId: SessionId) => void,
    onSessionTitled: (sessionId: SessionId, title: string) => void,
  ) => SessionDriver
  /** 書けた題を、メモリに持っている一覧へ重ねる（`SessionCatalog.noteTitled`）。 */
  readonly noteSessionTitled: (sessionId: SessionId, title: string) => void
  /**
   * 印が付いたことを、メモリに持っている一覧へ写す（`SessionCatalog.noteMarked`）。
   * 一覧に新しく行が載ったときだけ `listed`。
   */
  readonly noteSessionMarked: (
    sessionId: SessionId,
    pack: Pack,
    chat: boolean,
  ) => Promise<SessionMarkNote>
  /**
   * いま切り替え先として選べるセッションを一覧にする（同じパックの、同じモードのものだけ）。読めなかったときは空。
   * メモリに持っている一覧から出す（transcript の一覧は読まない）。
   */
  readonly listSessions: (pack: Pack, chat: boolean) => Promise<readonly SessionChoice[]>
  /**
   * メモリに持っている一覧を transcript の一覧から読み直す（`SessionCatalog.refresh`）。例外を投げない。
   * 駆動を返したあとで終わるので、起こし直しの `hello` を待たせない。
   */
  readonly refreshSessions: () => Promise<SessionCatalogRefresh>
  /** 前のセッションの記録を、画面に出す形のイベントに組み直す。 */
  readonly restoreEvents: (sessionId: SessionId, pack: Pack) => Promise<readonly RestoredEvent[]>
  /** 診断ログの書き込みの関数。{@link restoreEvents} が失敗したときだけ使う。 */
  readonly diagnosticLog: DiagnosticLog
  /** いまのエポックミリ秒（診断ログに打つ時刻）。 */
  readonly now: () => number
}

/**
 * セッションを起こす関数を作る。
 *
 * 順序は起動時も起こし直しも同じ:
 * パックを決める → 画面から名前が届いたときだけ覚える → `character-changed`・`chat-mode-changed`・
 * （雑談のときだけ `chat-topics-changed` と `remembered-lines-changed`）・
 * `session-default-changed`・`background-models-changed` を流す →
 * 続きのセッションを決める → 駆動を起こす（切り替え先の一覧は読み終えたときに流す） →
 * 続きから始まったなら履歴を組み直して流し終える → 一覧の読み直しを始める → 駆動を返す。
 * 読み直しは起こし直し（2代目以降）だけで、読み直した一覧を採ったときだけ切り替え先の一覧をもう一度流す。
 * 駆動を返したあとも、印で新しい行が一覧に載ったとき・Claude の題を書けたときは切り替え先の一覧を流し直す。
 *
 * 受け口は2つ。`onEvent` は駆動から新しく届くイベント、`onRestoredEvents` は前のセッションの記録を組み直した再生だけを、まとめて1回で渡す。
 * 分けるのは「どちらの口から来たか」を呼び出し側が知れるようにするためだけ。
 */
export function createSessionLaunch<Pack extends NamedCharacterPack>(
  ports: SessionLaunchPorts<Pack>,
): (
  onEvent: (event: SessionEvent) => EventReception,
  onRestoredEvents: (events: readonly RestoredEvent[]) => void,
  request: SessionLaunchRequest,
) => Promise<SessionDriver> {
  let launched = false
  return async (onEvent, onRestoredEvents, request) => {
    const firstLaunch = !launched
    launched = true
    const { selection } = request
    const { chat } = request
    const pack = ports.choosePack(selection)
    // 覚えるのは画面から名前が届いたときだけ。
    // 起動時やモードの切り替えでも覚えると、その回だけの指定（`TSUKUMO_CHARACTER`）や同梱の既定が次の起動の初期値として残ってしまう。
    if (selection.by === "name") {
      ports.rememberPack(pack)
    }
    onEvent(ports.characterEvent(pack))
    // アイテムの一覧と席も同じ理由で流し直す（画面はこのイベントでしか知れない）。
    onEvent(ports.itemsEvent())
    // 起こし直すと状態が初期値へ戻るので、雑談かどうかもここで流し直す（画面は `chat-mode-changed` でしか知れない）。
    onEvent({ kind: "chat-mode-changed", chat })
    // 最近の話題も同じ理由で流し直す。
    // 仕事のときは写しを読まない（起こし直しで状態が初期値の空へ戻っているので、流さなくても空のまま）。
    if (chat) {
      onEvent({ kind: "chat-topics-changed", topics: ports.readChatTopics(pack) })
      // 「覚えていること」も同じ理由で流し直す。
      // 仕事のときは読まない（仕事では雑談のサイドバーごと出ないので、状態が初期値の空のままでよい）。
      onEvent({ kind: "remembered-lines-changed", lines: ports.readRememberedLines(pack) })
    }
    // 新しいセッションの既定も同じ理由で流し直す（歯車が読む値）。
    // 読むのはここ1回だけで、同じ値をこれから起こす駆動にも渡す。
    const sessionDefault = ports.readSessionDefault()
    onEvent({ kind: "session-default-changed", sessionDefault })
    // 裏方のモデルも同じ理由で流し直す（歯車が読む値）。
    onEvent({ kind: "background-models-changed", backgroundModels: ports.readBackgroundModels() })
    // 話しかける間合いも同じ理由で流し直す。読むのはここ1回で、同じ値を駆動にも渡す。
    const speakingPace = ports.readSpeakingPace()
    onEvent({ kind: "speaking-pace-changed", speakingPace, scope: "launch" })
    // 歯車の見た目と演出の設定も同じ理由で流し直す（別のページで覚え直した値もここで揃う）。
    onEvent({ kind: "gear-preferences-changed", gearPreferences: ports.readGearPreferences() })

    const start = sessionStartOf(request.resume)
    // 切り替え先の一覧も、起こすたびに流し直す（画面はこのイベントでしか一覧を知れず、起こし直すと状態が初期値へ戻る）。
    // どれを出しているかも一緒に流すので、最初の依頼を送る前でも画面は居場所を指せる。
    // 画面へ渡す形（`current: string | undefined`）はここで畳む。`SessionStart` は core と adapter の間の語彙で、画面へ運ぶ語彙ではない。
    const announceSessions = (sessions: readonly SessionChoice[]): void => {
      onEvent({
        kind: "sessions-changed",
        sessions,
        current: start.kind === "resume" ? start.sessionId : undefined,
      })
    }
    // 新規のセッションが印で初めて一覧に載ったら、`current` を持たせずに流し直す（いまのセッションは動かさない）。
    const onSessionMarked = (sessionId: SessionId): void => {
      void (async () => {
        if ((await ports.noteSessionMarked(sessionId, pack, chat)) === "listed") {
          onEvent({ kind: "sessions-changed", sessions: await ports.listSessions(pack, chat) })
        }
      })()
    }
    const onSessionTitled = (sessionId: SessionId, title: string): void => {
      ports.noteSessionTitled(sessionId, title)
      void (async () => {
        onEvent({ kind: "sessions-changed", sessions: await ports.listSessions(pack, chat) })
      })()
    }
    // 一覧の読みは最初の代では transcript の全件を読み終えるまで解けない。駆動はそれを待たずに起こす。
    const listed = ports.listSessions(pack, chat)
    const restored = Promise.withResolvers<readonly RestoredEvent[]>()
    const driver = ports.startDriver(
      {
        pack,
        start,
        begins: selection.by === "restored" ? "dormant" : "awake",
        chat,
        sessionDefault,
        speakingPace,
      },
      onEvent,
      restored.promise,
      onSessionMarked,
      onSessionTitled,
    )
    void (async () => announceSessions(await listed))()

    // 流し終えてから駆動を返す。
    // 起こし直しの `hello` は駆動が返るのを待って配るので、ここで待たないと履歴の無い `hello` が先に出て、立ち絵の表情が既定から続きの表情へもう一度飛ぶ。
    restored.resolve(
      start.kind === "resume"
        ? await replayRestoredSession(ports, start.sessionId, pack, onRestoredEvents)
        : [],
    )
    // 最初の代の一覧は作った直後に読んだばかりなので、読み直すのは起こし直しからだけ。
    if (!firstLaunch) {
      void announceRefreshedSessions(ports, pack, chat, announceSessions)
    }

    return driver
  }
}

function sessionStartOf(resume: SessionResume): SessionStart {
  switch (resume.by) {
    case "id":
      return { kind: "resume", sessionId: resume.sessionId }
    case "new":
      return { kind: "new" }
  }
}

/** 一覧を読み直し、読み直した一覧を採ったときだけ切り替え先の一覧を流す。 */
async function announceRefreshedSessions<Pack extends NamedCharacterPack>(
  ports: SessionLaunchPorts<Pack>,
  pack: Pack,
  chat: boolean,
  announceSessions: (sessions: readonly SessionChoice[]) => void,
): Promise<void> {
  if ((await ports.refreshSessions()) === "refreshed") {
    announceSessions(await ports.listSessions(pack, chat))
  }
}

/**
 * 前のセッションの記録を組み直して流す。
 * claude 側の会話は続きから始めること自体が繋いでいるので、ここが失敗しても駆動は動き続ける（読めなかったぶんの履歴が画面に出ないだけ）。
 * 組み上がるのはこのプロセスのメモリの中だけで、どこにも書き出さない。
 * 戻り値は流した並び（読めなかったときは空）。
 */
async function replayRestoredSession<Pack extends NamedCharacterPack>(
  ports: SessionLaunchPorts<Pack>,
  sessionId: SessionId,
  pack: Pack,
  onRestoredEvents: (events: readonly RestoredEvent[]) => void,
): Promise<readonly RestoredEvent[]> {
  try {
    const events = await ports.restoreEvents(sessionId, pack)
    onRestoredEvents(events)
    return events
  } catch (error) {
    // 履歴が出ないだけで、セッションそのものは続く。
    ports.diagnosticLog.append([
      swallowedFailureFootprint(
        ports.now(),
        { feature: "session", place: "restore-events" },
        error,
      ),
    ])
    return []
  }
}
