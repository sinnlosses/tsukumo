// 印の付いたセッションの一覧と、利用者が挿したピンを、このプロセスのメモリに持つ。
// 切り替え先の一覧は持っている一覧から出し、SDK の一覧を読み直すのは作ったときと `refresh` のときだけ。
// 持つのは印・ID・時刻・見出しとピンの時刻だけで、会話の内容は持たない。

import { isPlainObject, omit } from "remeda"

import {
  type SessionChoice,
  type SessionPin,
  sessionPinAvailability,
  type SessionPinRefusal,
} from "../../../../shared/session/session-choice.ts"
import { parseSessionId, type SessionId } from "../../../../shared/session/session-id.ts"
import { isBlankText } from "../../../../shared/utils/blank-text.ts"
import { readSessionMark } from "./session-mark.ts"

/** Claude Code が transcript を消すまでの日数の既定（SDK の `cleanupPeriodDays` の既定）。 */
export const DEFAULT_CLEANUP_PERIOD_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** 印の付いたセッション1件（目印まで揃えた印と、目印を除いた印つき）。 */
export type TaggedSession = SessionChoice & {
  /** 目印まで揃えた印（{@link readSessionMark} が返す `tag`）。 */
  readonly tag: string
  /** 目印を除いた印（{@link readSessionMark} が返す `family`）。 */
  readonly family: string
}

export type SessionCatalog = {
  /**
   * 渡した印と同じパック・同じモードの、切り替え先として選べるセッション。目印では絞らない。
   * 作業ツリーを問わず全件を新しい順に並べる。
   * ピンの行には `pin` が付く。最初に読み終わるまでは待つ。
   */
  readonly listChoices: (tag: string) => Promise<readonly SessionChoice[]>
  /** 印で絞る前の SDK の一覧と、印を付けたセッションのID。最初に読み終わるまでは待つ。 */
  readonly listedIds: () => Promise<ListedSessionIds>
  /**
   * 一覧を読み直す。例外を投げない。
   * 読めなかったとき・後から始めた読み直しに追い越されたときは持っている一覧のままで、`kept` を返す。
   */
  readonly refresh: () => Promise<SessionCatalogRefresh>
  /**
   * このプロセスが印を付けた（付け直した）ことを、持っている一覧へ写す。
   * 印にも読んだ一覧にも無かったセッションを初めて載せたときだけ `listed`。最初に読み終わるまでは待つ。
   */
  readonly noteMarked: (sessionId: SessionId, tag: string) => Promise<SessionMarkNote>
  /**
   * ピンを挿す（`pinned` が true）か外す。挿すのは `tag` の一覧（{@link SessionCatalog.listChoices}）で {@link sessionPinAvailability} が `pinnable` のときだけ。
   * 通ったら保存先へ書き、同じ一覧を引き直して返す。すでにピンなら挿した時刻を変えない。外すのは一覧を問わず通す。
   * 最初に読み終わるまでは待つ。
   */
  readonly setPin: (sessionId: SessionId, pinned: boolean, tag: string) => Promise<SessionPinChange>
  /**
   * 利用者が打った題を書き、書けたら一覧の見出しに重ねて同じ一覧を引き直して返す。書けなければ重ねない。
   * 重ねは、読み直した一覧の行の最終更新が書いた時刻に追いつくまで残す。
   */
  readonly rename: (sessionId: SessionId, title: string, tag: string) => Promise<SessionRename>
  /** transcript に書けた題を、書かずに一覧の見出しへ重ねる。重ねを残す期間は {@link SessionCatalog.rename} と同じ。 */
  readonly noteTitled: (sessionId: SessionId, title: string) => void
}

/** 一覧にあるセッションのID。`unread` は SDK の一覧を一度も読めていないときで、1件も無い一覧とは別。 */
export type ListedSessionIds =
  | { readonly kind: "read"; readonly ids: ReadonlySet<SessionId> }
  | { readonly kind: "unread" }

/** 読み直した一覧を採ったか（`refreshed`）、持っている一覧のままか（`kept`）。 */
export type SessionCatalogRefresh = "refreshed" | "kept"

/** 印を写して一覧に新しく行が載ったか（`listed`）、もう載っていたか（`known`）。 */
export type SessionMarkNote = "listed" | "known"

/** ピンの操作が通って引き直した一覧（`changed`）か、断った理由（`refused`）。 */
export type SessionPinChange =
  | { readonly kind: "changed"; readonly choices: readonly SessionChoice[] }
  | { readonly kind: "refused"; readonly reason: SessionPinRefusal }

/** 題を書けて引き直した一覧（`renamed`）か、書けなかったか（`failed`）。 */
export type SessionRename =
  | { readonly kind: "renamed"; readonly choices: readonly SessionChoice[] }
  | { readonly kind: "failed" }

/** ピンの保存先。どの口も同期で、失敗しても投げない。 */
export type SessionPinStore = {
  /** 保存先にあるピン（セッションのID → 挿した時刻）。読めないものは落とす。 */
  readonly readAll: () => ReadonlyMap<SessionId, number>
  /** 無いときだけ書く（あれば挿した時刻を変えない）。 */
  readonly add: (sessionId: SessionId, pinnedAt: number) => void
  readonly remove: (sessionId: SessionId) => void
}

/** そのセッションの transcript が手元にあるか。 */
export type TranscriptPresence = "found" | "missing"

/**
 * 一覧を1つ作り、その場で1回読み始める。
 * `read` は SDK の `listSessions` の結果（外来の値）を返す。投げたら読めなかったものとして扱う。
 * `readCleanupPeriodDays` は SDK の実効の `cleanupPeriodDays`（外来の値）を返す。1 以上の整数でない・投げたら {@link DEFAULT_CLEANUP_PERIOD_DAYS}。
 * `transcriptPresence` は読んだ一覧に無いピンを確かめる口で、`missing` のときだけそのピンを保存先から消す。
 * `writeTitle` は利用者が打った題を transcript に書く口で、失敗は投げずに `failed` で返す。
 * `now` は印を写すときの `lastModified` と、ピンを挿した時刻・題を書いた時刻に使う。
 * `cwd` はこのプロセスを起こした作業ディレクトリで、SDK の `cwd` と同じ行を「いまの作業ツリー」とする。
 */
export function createSessionCatalog(options: {
  readonly read: () => Promise<unknown>
  readonly readCleanupPeriodDays: () => Promise<unknown>
  readonly transcriptPresence: (sessionId: SessionId) => Promise<TranscriptPresence>
  readonly pinStore: SessionPinStore
  readonly writeTitle: (sessionId: SessionId, title: string) => Promise<"written" | "failed">
  readonly now: () => number
  readonly cwd: string
}): SessionCatalog {
  type Marked = { readonly sessionId: SessionId; readonly tag: string; readonly at: number }
  type Reading = ({ readonly kind: "read" } & CatalogSnapshot) | { readonly kind: "unreadable" }

  const readOnce = async (): Promise<Reading> => {
    const cleanupPeriodDays = readCleanupPeriodDays(options.readCleanupPeriodDays)
    try {
      const listed = await options.read()
      return {
        kind: "read",
        sessions: readTaggedSessions(listed, options.cwd),
        listedIds: { kind: "read", ids: readListedIds(listed) },
        cleanupPeriodDays: await cleanupPeriodDays,
      }
    } catch {
      // 一覧が読めないことは unreadable の応答にする
      return { kind: "unreadable" }
    }
  }

  // セッションごとに最新の印だけを持つ。読み直した一覧に載った印は捨てる。
  let marks: ReadonlyMap<SessionId, Marked> = new Map()
  // セッションのID → 挿した時刻。読みを採るたびに保存先から読み直す。
  let pins: ReadonlyMap<SessionId, number> = new Map()
  // セッションのID → 一覧に重ねる題（利用者か Claude が付けたもの）と、その時刻。
  let titles: ReadonlyMap<SessionId, { readonly title: string; readonly at: number }> = new Map()
  let refreshCount = 0

  const forgetIfVanished = async (sessionId: SessionId): Promise<void> => {
    try {
      if ((await options.transcriptPresence(sessionId)) === "missing") {
        options.pinStore.remove(sessionId)
        pins = withoutKey(pins, sessionId)
      }
    } catch {
      // 確かめられなかったピンは、transcript が残っているものとして残す
    }
  }

  // 保存先のピンを読み直し、読めた一覧に無いピンの transcript を待たずに確かめる。
  const adopt = (reading: Reading): CatalogSnapshot => {
    pins = options.pinStore.readAll()
    if (reading.kind === "unreadable") {
      return {
        sessions: [],
        listedIds: { kind: "unread" },
        cleanupPeriodDays: DEFAULT_CLEANUP_PERIOD_DAYS,
      }
    }
    const listed = new Set(reading.sessions.map((session) => session.sessionId))
    for (const sessionId of [...pins.keys()].filter((id) => !listed.has(id))) {
      void forgetIfVanished(sessionId)
    }
    return reading
  }

  let loaded: Promise<CatalogSnapshot> = readOnce().then(adopt)

  const choicesOf = (snapshot: CatalogSnapshot, tag: string): readonly SessionChoice[] => {
    const worktree = worktreeNameOf(options.cwd, undefined)
    const sessions = [...marks.values()]
      .reduce((listed, marked) => withSessionMark(listed, marked, worktree), snapshot.sessions)
      .map((session) => {
        const titled = titles.get(session.sessionId)
        return titled === undefined ? session : { ...session, heading: titled.title }
      })
    return listMarkedSessions(sessions, tag, pins, snapshot.cleanupPeriodDays)
  }

  return {
    listChoices: async (tag) => choicesOf(await loaded, tag),
    listedIds: async () => {
      const { listedIds } = await loaded
      return listedIds.kind === "unread"
        ? listedIds
        : { kind: "read", ids: new Set([...listedIds.ids, ...marks.keys()]) }
    },
    refresh: async () => {
      refreshCount += 1
      const started = refreshCount
      const reading = await readOnce()
      // 後から始めた読み直しが先に終わっていたら、古いほうは採らない。
      if (reading.kind !== "read" || started !== refreshCount) {
        return "kept"
      }
      loaded = Promise.resolve(adopt(reading))
      marks = unreflectedMarks(marks, reading.sessions)
      titles = new Map(
        [...titles].filter(
          ([sessionId, { at }]) =>
            !reading.sessions.some(
              (session) => session.sessionId === sessionId && session.lastModified >= at,
            ),
        ),
      )
      return "refreshed"
    },
    noteMarked: async (sessionId, tag) => {
      if (readSessionMark(tag) === undefined) {
        return "known"
      }
      const marked = marks.has(sessionId)
      marks = new Map(marks).set(sessionId, { sessionId, tag, at: options.now() })
      const { sessions } = await loaded
      return marked || sessions.some((session) => session.sessionId === sessionId)
        ? "known"
        : "listed"
    },
    // 判定・書き込み・引き直しの間に await を挟まない（挟むと上限と二重の挿しの判定が崩れる）。
    setPin: async (sessionId, pinned, tag) => {
      const snapshot = await loaded
      if (pinned) {
        const availability = sessionPinAvailability(choicesOf(snapshot, tag), sessionId)
        if (availability !== "pinnable") {
          return { kind: "refused", reason: availability }
        }
        if (!pins.has(sessionId)) {
          const pinnedAt = options.now()
          options.pinStore.add(sessionId, pinnedAt)
          pins = new Map(pins).set(sessionId, pinnedAt)
        }
      } else {
        options.pinStore.remove(sessionId)
        pins = withoutKey(pins, sessionId)
      }
      return { kind: "changed", choices: choicesOf(snapshot, tag) }
    },
    rename: async (sessionId, title, tag) => {
      const at = options.now()
      if ((await options.writeTitle(sessionId, title)) === "failed") {
        return { kind: "failed" }
      }
      titles = new Map(titles).set(sessionId, { title, at })
      return { kind: "renamed", choices: choicesOf(await loaded, tag) }
    },
    noteTitled: (sessionId, title) => {
      titles = new Map(titles).set(sessionId, { title, at: options.now() })
    },
  }
}

/**
 * SDK の `cwd`・`gitBranch`（外来の値）を作業ツリーの名前へ畳む（`SessionChoice.worktree`）。
 * `cwd` の末尾の空でないディレクトリ名、無ければ空白だけでない `gitBranch`。どちらも無ければ undefined。
 */
export function worktreeNameOf(cwd: unknown, gitBranch: unknown): string | undefined {
  const directory =
    typeof cwd === "string" ? cwd.split("/").findLast((part) => part !== "") : undefined
  return (
    directory ?? (typeof gitBranch === "string" && gitBranch.trim() !== "" ? gitBranch : undefined)
  )
}

/** 一覧の行のピン。消える見込みの時刻は transcript の最終更新に `cleanupPeriodDays` 日を足した時刻。 */
export function sessionPinOf(
  pinnedAt: number,
  lastModified: number,
  cleanupPeriodDays: number,
): SessionPin {
  return { pinnedAt, expiresAt: lastModified + cleanupPeriodDays * DAY_MS }
}

/** 採った読み（印の付いたセッションの並び・印で絞る前のID・transcript を消すまでの日数）。 */
type CatalogSnapshot = {
  readonly sessions: readonly TaggedSession[]
  readonly listedIds: ListedSessionIds
  readonly cleanupPeriodDays: number
}

/** 外来の日数を、1 以上の整数のときだけ採る。 */
async function readCleanupPeriodDays(read: () => Promise<unknown>): Promise<number> {
  try {
    const days = await read()
    return typeof days === "number" && Number.isInteger(days) && days >= 1
      ? days
      : DEFAULT_CLEANUP_PERIOD_DAYS
  } catch {
    // 日数が読めないときは Claude Code の既定の日数で数える
    return DEFAULT_CLEANUP_PERIOD_DAYS
  }
}

function withoutKey<V>(map: ReadonlyMap<SessionId, V>, key: SessionId): ReadonlyMap<SessionId, V> {
  return new Map([...map].filter(([candidate]) => candidate !== key))
}

/** 一覧にまだ載っていない印だけを残す。載っているとは、同じ ID で同じ印・最終更新が印を付けた時刻以降のこと。 */
function unreflectedMarks<Marked extends { readonly tag: string; readonly at: number }>(
  marks: ReadonlyMap<SessionId, Marked>,
  sessions: readonly TaggedSession[],
): ReadonlyMap<SessionId, Marked> {
  const listed = new Map(sessions.map((session) => [session.sessionId, session]))
  return new Map(
    [...marks].filter(([sessionId, marked]) => {
      const session = listed.get(sessionId)
      return (
        session === undefined ||
        session.tag !== readSessionMark(marked.tag)?.tag ||
        session.lastModified < marked.at
      )
    }),
  )
}

/**
 * SDK の `listSessions` が返した一覧（外来の値）を、印の付いたセッションの並びにする。
 * tsukumo の印を持たないもの・形が壊れているものは落とす（同じ cwd の素の `claude` のセッションはここで消える）。
 * 作業ツリーの名前が取れないものも落とす。
 * 一覧そのものが配列でなければ空。
 */
function readTaggedSessions(sessions: unknown, cwd: string): readonly TaggedSession[] {
  return Array.isArray(sessions) ? sessions.flatMap((session) => taggedSession(session, cwd)) : []
}

/** SDK の `listSessions` が返した一覧（外来の値）から、印の有無を問わずIDを読む。IDの綴りでないものは落とす。 */
function readListedIds(sessions: unknown): ReadonlySet<SessionId> {
  return new Set(
    Array.isArray(sessions)
      ? sessions.flatMap((session: unknown) => {
          const id =
            isPlainObject(session) && typeof session.sessionId === "string"
              ? parseSessionId(session.sessionId)
              : undefined
          return id === undefined ? [] : [id]
        })
      : [],
  )
}

/**
 * 印を付けたことを並びへ写す。一覧に無いセッションなら足す（見出しは次に読み直すまで無い）。
 * 足す行は、このプロセスの作業ツリー（名前は `worktree`）の行になる。
 * `lastModified` は新しいほうを採る。
 * tsukumo の印として読めない `tag` か、足す行の作業ツリーの名前が無いなら並びをそのまま返す。
 */
function withSessionMark(
  sessions: readonly TaggedSession[],
  marked: { readonly sessionId: SessionId; readonly tag: string; readonly at: number },
  worktree?: string,
): readonly TaggedSession[] {
  const mark = readSessionMark(marked.tag)
  if (mark === undefined) {
    return sessions
  }

  const existing = sessions.find((session) => session.sessionId === marked.sessionId)
  if (existing === undefined) {
    return worktree === undefined
      ? sessions
      : [
          ...sessions,
          {
            markNumber: mark.markNumber,
            tag: mark.tag,
            family: mark.family,
            sessionId: marked.sessionId,
            lastModified: marked.at,
            startedAt: marked.at,
            heading: undefined,
            worktree,
            inCurrentWorktree: true,
          },
        ]
  }

  const updated: TaggedSession = {
    ...existing,
    markNumber: mark.markNumber,
    tag: mark.tag,
    family: mark.family,
    lastModified: Math.max(existing.lastModified, marked.at),
  }
  return [...sessions.filter((session) => session.sessionId !== marked.sessionId), updated]
}

/**
 * 切り替え先として選べるセッションを一覧にする（印そのものがセッションの一覧で、別に持つのはピンの時刻だけ）。
 * 渡した `tag` と同じパック・同じモード（目印を除いた印）のものだけを、作業ツリーを問わず新しい順に並べる。
 * 印は目印まで揃えてあるので、目印の無い印も同じパック・モードの一覧に並ぶ。
 */
function listMarkedSessions(
  sessions: readonly TaggedSession[],
  tag: string,
  pins: ReadonlyMap<SessionId, number>,
  cleanupPeriodDays: number,
): readonly SessionChoice[] {
  const family = readSessionMark(tag)?.family
  return sessions
    .filter((session) => family !== undefined && session.family === family)
    .toSorted((left, right) => right.lastModified - left.lastModified)
    .map((session) => choiceOf(session, pins, cleanupPeriodDays))
}

function choiceOf(
  session: TaggedSession,
  pins: ReadonlyMap<SessionId, number>,
  cleanupPeriodDays: number,
): SessionChoice {
  const choice = omit(session, ["tag", "family"])
  const pinnedAt = pins.get(session.sessionId)
  return pinnedAt === undefined
    ? choice
    : { ...choice, pin: sessionPinOf(pinnedAt, session.lastModified, cleanupPeriodDays) }
}

/**
 * 一覧の要素1つを、印の付いたセッションとして受け取る。読めないものは空の並びにして落とす。
 * `cwd` は起動した作業ディレクトリで、SDK の `cwd` と同じなら「いまの作業ツリー」の行にする。
 */
function taggedSession(value: unknown, cwd: string): readonly TaggedSession[] {
  if (!isPlainObject(value) || typeof value.tag !== "string") {
    return []
  }

  const mark = readSessionMark(value.tag)
  const sessionId =
    typeof value.sessionId === "string" ? parseSessionId(value.sessionId) : undefined
  const lastModified = value.lastModified
  const worktree = worktreeNameOf(value.cwd, value.gitBranch)
  return mark !== undefined &&
    worktree !== undefined &&
    sessionId !== undefined &&
    typeof lastModified === "number" &&
    Number.isFinite(lastModified)
    ? [
        {
          markNumber: mark.markNumber,
          tag: mark.tag,
          family: mark.family,
          sessionId,
          lastModified,
          startedAt:
            typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
              ? value.createdAt
              : lastModified,
          heading: headingFrom(value.summary),
          worktree,
          inCurrentWorktree: value.cwd === cwd,
        },
      ]
    : []
}

/** SDK の `summary`（外来の値）を行の見出しへ畳む。文字列でない・空・空白だけなら無いものとして畳む（`SessionChoice.heading`）。 */
function headingFrom(summary: unknown): string | undefined {
  return typeof summary === "string" && !isBlankText(summary) ? summary : undefined
}
