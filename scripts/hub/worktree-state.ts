// 作業ツリーの様子（既定のブランチとの差・未コミットの件数・着手中のタスク）の形と、git・tw の出力の読み方、行の補足の字の組み方。外の世界に触らない。

import { claimsSchema } from "../../src/server/usage/adapter/tw-claim-list.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"

/** `ahead` は HEAD にだけあるコミット数、`behind` は既定のブランチにだけあるコミット数。 */
export type WorktreeState = {
  readonly ahead: number
  readonly behind: number
  readonly uncommitted: number
  readonly tasks: readonly string[]
}

/** 作業ツリー1つの様子。コマンドが1つでも失敗・時間切れなら `unreadable`。 */
export type WorktreeStateReading =
  | { readonly path: string; readonly kind: "ok"; readonly text: string }
  | { readonly path: string; readonly kind: "unreadable" }

/** `origin/HEAD` の指す先が読めなかったときの既定のブランチ。 */
export const FALLBACK_DEFAULT_BRANCH = "main"

/** `git symbolic-ref --short refs/remotes/origin/HEAD`（`origin/main`）の出力。空なら undefined。 */
export function parseDefaultBranch(output: string): string | undefined {
  const name = output.trim()
  return name === "" ? undefined : name
}

/** `git rev-list --left-right --count HEAD...<既定>`（`<ahead>\t<behind>`）の出力。 */
export function parseAheadBehind(
  output: string,
): { readonly ahead: number; readonly behind: number } | undefined {
  const match = /^(\d+)\s+(\d+)\s*$/u.exec(output)
  return match === null ? undefined : { ahead: Number(match[1]), behind: Number(match[2]) }
}

/** `git status --porcelain` の行数。 */
export function countPorcelainLines(output: string): number {
  return output.split("\n").filter((line) => line !== "").length
}

/** `tw status --claims` の出力のタスク ID。形が違えば undefined。 */
export function parseClaimedTasks(output: string): readonly string[] | undefined {
  return parseJsonWith(claimsSchema, output)?.claims.map((claim) => claim.task)
}

/** `↑3 ↓1・未コミット 5・<タスク ID>`。差が無い・未コミットが無い・着手が無い項は出さない。 */
export function formatWorktreeState(state: WorktreeState): string {
  const diff = [
    ...(state.ahead > 0 ? [`↑${String(state.ahead)}`] : []),
    ...(state.behind > 0 ? [`↓${String(state.behind)}`] : []),
  ].join(" ")
  return [
    ...(diff === "" ? [] : [diff]),
    ...(state.uncommitted > 0 ? [`未コミット ${String(state.uncommitted)}`] : []),
    ...(state.tasks.length > 0 ? [state.tasks.join(" ")] : []),
  ].join("・")
}
