// セッションの状態の畳み込みのテストが共有する、畳み込みの道具。

import {
  TASK_STATUSES,
  type TaskSummaryItem,
  type TaskSummaryResult,
  type TaskSummaryStatus,
} from "../../src/shared/repository/task-summary.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"

// 時刻に依らないテストでは `now` を固定の 0 で流す（時刻を見る畳み込みは
// applySessionEvent を直接呼び、進める時刻を明示する）。
export function apply(...events: readonly SessionEvent[]): SessionState {
  return events.reduce((view, event) => applySessionEvent(view, event, 0), INITIAL_SESSION_STATE)
}

/**
 * `state.session` が `running`（`init` 済みで `permissionMode` も分かっている）である前提で
 * 取り出す。まだなら失敗させる。`running` という名前は他のテストがローカル変数として
 * 使っている（ツールが動いている状態の意味）ので、ここでは衝突しないよう `runningSession`
 * にする。`model` はここに無い（`SessionState.model` を直接読む。`session` の外にある
 * 理由は `SessionInfo` 冒頭のコメント）。
 */
export function runningSession(
  state: SessionState,
): Extract<SessionState["session"], { kind: "running" }> {
  if (state.session.kind !== "running") {
    throw new Error("session-info がまだ届いていない、または permissionMode が未確定")
  }
  return state.session
}

/** 語から {@link TaskSummaryStatus} を作る。語彙の外の語は `other`。 */
export function taskStatusOfWord(word: string): TaskSummaryStatus {
  const status = TASK_STATUSES.find((candidate) => candidate === word)
  return status === undefined ? { kind: "other", raw: word } : { kind: "known", status }
}

/** 手で書いた架空のタスク1件。`overrides` で項目を差し替える。状態は語で、既定は todo。 */
export function fakeTaskItem(
  id: string,
  overrides: Partial<Omit<TaskSummaryItem, "id" | "status">> & { readonly status?: string } = {},
): TaskSummaryItem {
  const { status = "todo", ...rest } = overrides
  return {
    id,
    summary: `架空のタスク ${id}`,
    status: taskStatusOfWord(status),
    dependencies: [],
    waitingFor: [],
    labels: [],
    difficulty: undefined,
    loopable: undefined,
    importance: "normal",
    urgency: "normal",
    body: "",
    location: { kind: "none" },
    createdAtEpochMilliseconds: 0,
    ...rest,
  }
}

export function fakeStatusTask(
  id: string,
  status: string,
  overrides: Partial<TaskSummaryItem> = {},
): TaskSummaryItem {
  return {
    ...fakeTaskItem(id, { summary: `架空の${id}`, difficulty: "sonnet", status }),
    ...overrides,
  }
}

/** 読めたタスク一覧。切って落とした閉じたタスクの件数は既定で 0。 */
export function knownTaskSummary(
  items: readonly TaskSummaryItem[],
  omittedClosedCount: number = 0,
): Extract<TaskSummaryResult, { readonly kind: "known" }> {
  return { kind: "known", items, omittedClosedCount }
}

/** `sessionId` が分かっている（`identified` か `running`）ときだけ返す。まだなら undefined。 */
export function sessionIdOf(state: SessionState): string | undefined {
  return state.session.kind === "starting" ? undefined : state.session.sessionId
}
