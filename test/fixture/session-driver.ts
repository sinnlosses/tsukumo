// 駆動（`SessionDriver`）の代役。本物の claude は起こさず、呼ばれた口と引数を順に覚える。

import type {
  HibernationCarry,
  OutgoingPrompt,
  PromptOpening,
  SessionDriver,
} from "../../src/server/session-driver/core/session-driver.ts"
import type { SessionDigest } from "../../src/shared/session/session-digest.ts"
import type { RestoredEvent, SessionEvent } from "../../src/shared/session/session-event.ts"
import type { SessionTurnList } from "../../src/shared/session/session-turn-list.ts"
import { readyContextUsage } from "./context-usage.ts"
import { readyPlanUsage } from "./plan-usage.ts"

/** 呼ばれた回数と引数だけを覚える、テスト用の駆動。 */
export type StubDriver = {
  readonly driver: SessionDriver
  readonly emit: (event: SessionEvent) => void
  readonly attach: (onEvent: (event: SessionEvent) => void) => void
  /**
   * 復元の再生（`onRestoredEvents`）をまとめて1回で流す。駆動由来（`emit`）とは別の関数
   * （`docs/architecture/character-pack.md`「復元の再生は駆動と別の関数」）。
   */
  readonly emitRestored: (events: readonly RestoredEvent[]) => void
  readonly attachRestored: (onRestoredEvents: (events: readonly RestoredEvent[]) => void) => void
  readonly calls: string[]
  answerable: boolean
  /** `driver.ended()` が返す値。 */
  ended: boolean
}

/** 添付の無い、文面だけの依頼（駆動の `prompt` へ渡す形）。 */
export function outgoingPrompt(text: string): OutgoingPrompt {
  return { text, images: [], documents: [] }
}

/** 駆動が返すセッションの中身。 */
export const FAKE_SESSION_DIGEST: SessionDigest = {
  kind: "known",
  requestCount: 3,
  summary: "架空の要約",
  remaining: undefined,
  lastLine: "架空のセリフ",
}

/** 駆動が返す依頼と結論の並び。 */
export const FAKE_SESSION_TURN_LIST: SessionTurnList = {
  kind: "known",
  turns: [{ request: "架空の依頼", conclusion: "架空の結論。" }],
  omittedCount: 0,
}

export function createStubDriver(): StubDriver {
  const calls: string[] = []
  let onEvent: (event: SessionEvent) => void = () => {}
  let onRestoredEvents: (events: readonly RestoredEvent[]) => void = () => {}
  const stub = {
    driver: {
      prompt: (prompt: OutgoingPrompt, opening: PromptOpening) =>
        calls.push(`prompt:${opening}:${prompt.text}`),
      promptWithoutRecord: (text: string) => calls.push(`promptWithoutRecord:${text}`),
      interrupt: () => {
        calls.push("interrupt")
        return Promise.resolve()
      },
      answer: (id: string) => {
        calls.push(`answer:${id}`)
        return stub.answerable
      },
      pending: () => [],
      readContextUsage: () => {
        calls.push("readContextUsage")
        return Promise.resolve(readyContextUsage())
      },
      readPlanUsage: () => {
        calls.push("readPlanUsage")
        return Promise.resolve(readyPlanUsage())
      },
      readSessionDigest: (sessionId: string) => {
        calls.push(`readSessionDigest:${sessionId}`)
        return Promise.resolve(FAKE_SESSION_DIGEST)
      },
      readSessionTurns: (sessionId: string) => {
        calls.push(`readSessionTurns:${sessionId}`)
        return Promise.resolve(FAKE_SESSION_TURN_LIST)
      },
      setModel: (model: string) => {
        calls.push(`setModel:${model}`)
        return Promise.resolve()
      },
      setEffort: (effort: string) => {
        calls.push(`setEffort:${effort}`)
        return Promise.resolve()
      },
      setPermissionMode: (mode: string) => {
        calls.push(`setPermissionMode:${mode}`)
        return Promise.resolve()
      },
      noteUserTitle: () => calls.push("noteUserTitle"),
      ended: () => stub.ended,
      close: () => {
        calls.push("close")
        return Promise.resolve()
      },
      hibernate: (carry: HibernationCarry) =>
        calls.push(
          `hibernate:${carry.model ?? ""}:${carry.effort ?? ""}:${carry.permissionMode ?? ""}`,
        ),
    },
    emit: (event: SessionEvent) => onEvent(event),
    attach: (next: (event: SessionEvent) => void) => {
      onEvent = next
    },
    emitRestored: (events: readonly RestoredEvent[]) => onRestoredEvents(events),
    attachRestored: (next: (events: readonly RestoredEvent[]) => void) => {
      onRestoredEvents = next
    },
    calls,
    answerable: true,
    ended: false,
  }
  return stub
}
