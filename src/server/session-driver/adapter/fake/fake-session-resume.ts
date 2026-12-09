// 疑似セッションの続き。名指しの場面が持つ過去の transcript を、続きとして探す・組み直す。
// transcript は疑似セッションに手書きした架空のメッセージ列で、組み直しは本物と同じ変換を通る。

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
 * 名指しの場面が `resume` に過去の transcript を指しているときだけ、それを切り替え先の1件に出す一覧。
 * 印の目印（ポート）は渡された印のものを使い、行は起こした作業ディレクトリ `cwd` のいまの作業ツリーの行にする。
 * ピンは保存先に書かずメモリだけに持つ（利用者の本物のピンに触れない）。`now` は挿した時刻に使う。
 */
export function createFakeSessionCatalog(
  session: FakeSession,
  scene: string | undefined,
  cwd: string,
  now: () => number,
): SessionCatalog {
  const resume = session.turns.find((candidate) => candidate.name === scene)?.resume
  const sessionId = session.pastSessions.find((past) => past.sessionId === resume)?.sessionId
  const worktree = worktreeNameOf(cwd, undefined)
  let pins: ReadonlyMap<SessionId, number> = new Map()
  const choicesOf = (tag: string): readonly SessionChoice[] => {
    const viewPort = readSessionMark(tag)?.viewPort
    if (sessionId === undefined || viewPort === undefined || worktree === undefined) {
      return []
    }
    const choice: SessionChoice = {
      viewPort,
      sessionId,
      lastModified: 0,
      startedAt: 0,
      heading: undefined,
      worktree,
      inCurrentWorktree: true,
    }
    const pinnedAt = pins.get(sessionId)
    return [
      pinnedAt === undefined
        ? choice
        : {
            ...choice,
            pin: sessionPinOf(pinnedAt, choice.lastModified, DEFAULT_CLEANUP_PERIOD_DAYS),
          },
    ]
  }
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
    refresh: () => Promise.resolve("kept"),
    noteMarked: () => Promise.resolve("known"),
    setPin: (target, pinned, tag) => Promise.resolve(setPin(target, pinned, tag)),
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
