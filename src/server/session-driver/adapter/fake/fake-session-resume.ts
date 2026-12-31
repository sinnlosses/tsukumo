// 疑似セッションの続き。名指しの場面が持つ過去の transcript を、続きとして探す・組み直す。
// transcript は疑似セッションに手書きした架空のメッセージ列で、組み直しは本物と同じ変換を通る。

import { omit } from "remeda"

import type { Expression } from "../../../../shared/character-pack/expression.ts"
import {
  type SessionChoice,
  sessionPinAvailability,
} from "../../../../shared/session/session-choice.ts"
import type { RestoredEvent } from "../../../../shared/session/session-event.ts"
import type { SessionId } from "../../../../shared/session/session-id.ts"
import { EMPTY_INPUT_LEDGER } from "../../core/session/input-ledger.ts"
import {
  DEFAULT_CLEANUP_PERIOD_DAYS,
  sessionPinOf,
  worktreeNameOf,
  type SessionCatalog,
  type SessionPinChange,
} from "../../core/session/session-catalog.ts"
import { readSessionMark } from "../../core/session/session-mark.ts"
import { toRestoredEvents } from "../../core/session/session-restore.ts"
import type { FakeSession } from "./fake-session.ts"

/**
 * 名指しの場面が流す最後の `sessions-changed` の行を土台にした一覧。
 * 流さない場面では、`resume` に過去の transcript を指しているときだけそれを1件に出す（目印は渡された印のもの、行は `cwd` のいまの作業ツリーの行）。
 * ピンと題は保存先にも transcript にも書かずメモリだけに持つ（利用者の本物のピンと transcript に触れない）。`now` は挿した時刻に使う。
 */
export function createFakeSessionCatalog(
  session: FakeSession,
  scene: string | undefined,
  cwd: string,
  now: () => number,
): SessionCatalog {
  const named = session.turns.find((candidate) => candidate.name === scene)
  const scripted = named?.steps
    .flatMap((step) => (step.event.kind === "sessions-changed" ? [step.event.sessions] : []))
    .at(-1)
  const sessionId = session.pastSessions.find((past) => past.sessionId === named?.resume)?.sessionId
  const worktree = worktreeNameOf(cwd, undefined)
  let pins: ReadonlyMap<SessionId, number> = new Map(
    (scripted ?? []).flatMap((choice): readonly (readonly [SessionId, number])[] =>
      choice.pin === undefined ? [] : [[choice.sessionId, choice.pin.pinnedAt]],
    ),
  )
  let titles: ReadonlyMap<SessionId, string> = new Map()
  const baseOf = (tag: string): readonly SessionChoice[] => {
    if (scripted !== undefined) {
      return scripted
    }
    const markNumber = readSessionMark(tag)?.markNumber
    return sessionId === undefined || markNumber === undefined || worktree === undefined
      ? []
      : [
          {
            markNumber,
            sessionId,
            lastModified: 0,
            startedAt: 0,
            heading: undefined,
            worktree,
            inCurrentWorktree: true,
          },
        ]
  }
  const choicesOf = (tag: string): readonly SessionChoice[] =>
    baseOf(tag).map((choice) => {
      const titled = {
        ...omit(choice, ["pin"]),
        heading: titles.get(choice.sessionId) ?? choice.heading,
      }
      const pinnedAt = pins.get(choice.sessionId)
      return pinnedAt === undefined
        ? titled
        : {
            ...titled,
            pin: sessionPinOf(pinnedAt, choice.lastModified, DEFAULT_CLEANUP_PERIOD_DAYS),
          }
    })
  const setPin = (target: SessionId, pinned: boolean, tag: string): SessionPinChange => {
    if (!pinned) {
      pins = new Map([...pins].filter(([candidate]) => candidate !== target))
      return { kind: "changed", choices: choicesOf(tag) }
    }
    const availability = sessionPinAvailability(choicesOf(tag), target)
    if (availability !== "pinnable") {
      return { kind: "refused", reason: availability }
    }
    if (!pins.has(target)) {
      pins = new Map(pins).set(target, now())
    }
    return { kind: "changed", choices: choicesOf(tag) }
  }
  return {
    listChoices: (tag) => Promise.resolve(choicesOf(tag)),
    listedIds: () =>
      Promise.resolve({
        kind: "read",
        ids: new Set(
          [...(scripted ?? []), ...session.pastSessions].map((known) => known.sessionId),
        ),
      }),
    refresh: () => Promise.resolve("kept"),
    noteMarked: () => Promise.resolve("known"),
    setPin: (target, pinned, tag) => Promise.resolve(setPin(target, pinned, tag)),
    rename: (target, title, tag) => {
      titles = new Map(titles).set(target, title)
      return Promise.resolve({ kind: "renamed", choices: choicesOf(tag) })
    },
    noteTitled: (target, title) => {
      titles = new Map(titles).set(target, title)
    },
  }
}

/** 過去の transcript を画面の履歴の組み直しに通す。知らない ID は空。 */
export function readFakeRestoredEvents(
  session: FakeSession,
  sessionId: SessionId,
  expressions: readonly Expression[],
): readonly RestoredEvent[] {
  const past = session.pastSessions.find((candidate) => candidate.sessionId === sessionId)
  return past === undefined ? [] : toRestoredEvents(past.messages, expressions, EMPTY_INPUT_LEDGER)
}
