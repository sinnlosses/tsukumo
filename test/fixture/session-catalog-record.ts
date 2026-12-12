// セッションの一覧（`createSessionCatalog`）のテストが共有する、印・作業ディレクトリ・SDK の行の代役と、一覧の行の期待。

import { createSessionCatalog } from "../../src/server/session-driver/core/session/session-catalog.ts"
import { sessionTag } from "../../src/server/session-driver/core/session/session-mark.ts"
import type { SessionChoice } from "../../src/shared/session/session-choice.ts"
import { DEFAULT_VIEW_PORT } from "../../src/shared/view-server/view-port.ts"
import { pinlessCatalogPorts } from "./session-catalog.ts"

// 印はキャラクターパックごと・雑談かどうか・ビューのポートごとに違う
// （`tsukumo:<パック名>@7327` と `tsukumo:<パック名>:chat@7327`。目印はポート番号そのもの）。
export const TAG = sessionTag("架空のパック", false, DEFAULT_VIEW_PORT)
export const CHAT_TAG = sessionTag("架空のパック", true, DEFAULT_VIEW_PORT)
export const OTHER_PACK_TAG = sessionTag("別の架空のパック", false, DEFAULT_VIEW_PORT)
// 2つめの tsukumo（ポートが1つずれたぶん、目印も 7328 になる）。
export const SECOND_TAG = sessionTag("架空のパック", false, DEFAULT_VIEW_PORT + 1)

// tsukumo を起こした作業ディレクトリ（いまの作業ツリー）と、同じリポジトリの別の作業ツリー。
export const CWD = "/work/架空のリポジトリ/main"
export const WORKTREE = "main"
export const OTHER_CWD = "/work/架空のリポジトリ/wt-other"
export const OTHER_WORKTREE = "wt-other"

export function sessionInfo(sessionId: string, lastModified: number, tag: string): unknown {
  return { sessionId, lastModified, tag, cwd: CWD, summary: `架空の見出し ${sessionId}` }
}

export function sessionRecord(overrides: Readonly<Record<string, unknown>>): unknown {
  return {
    sessionId: "s-0",
    summary: "架空のセッション",
    lastModified: 1_000,
    cwd: CWD,
    ...overrides,
  }
}

/** 一覧に出る行1件の期待。既定はいまの作業ツリーの、既定のポートの行。 */
export function choiceOf(
  sessionId: string,
  lastModified: number,
  overrides: Partial<SessionChoice> = {},
) {
  return {
    viewPort: DEFAULT_VIEW_PORT,
    sessionId,
    lastModified,
    startedAt: lastModified,
    heading: "架空のセッション",
    worktree: WORKTREE,
    inCurrentWorktree: true,
    ...overrides,
  }
}

/** 読むたびに、渡した順に結果を返す偽の `listSessions`。読んだ回数も数える。 */
export function scriptedRead(results: readonly (() => Promise<unknown>)[]): {
  readonly read: () => Promise<unknown>
  readonly count: () => number
} {
  let count = 0
  return {
    read: () => {
      const next = results[count] ?? results.at(-1)
      count += 1
      return next === undefined ? Promise.resolve([]) : next()
    },
    count: () => count,
  }
}

export function catalogOf(sessions: unknown): ReturnType<typeof createSessionCatalog> {
  return createSessionCatalog({
    read: () => Promise.resolve(sessions),
    now: () => 1_000,
    cwd: CWD,
    ...pinlessCatalogPorts(),
  })
}

export function listChoicesOf(sessions: unknown, tag: string): Promise<readonly SessionChoice[]> {
  return catalogOf(sessions).listChoices(tag)
}
