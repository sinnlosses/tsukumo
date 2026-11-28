// 最後に受け取った SDK の累計（トークン消費の増分を引く基準）を、claude 側のセッションIDごとに持つ入れ物。
// 駆動の代をまたいで持つ。続きから起こしたセッションの `result` は transcript に保存した累計から続くので、前の代の基準を引き継がないと最初のターンが累計ぶんの再計上になる。
// プロセスの中だけに持ち、ファイルには残さない。数とモデルの名前しか入らない。

import type { ModelTokenUsage } from "../../../shared/usage/token-usage.ts"

export type TokenUsageBaselines = {
  readonly has: (sessionId: string) => boolean
  /** 基準が無いセッションは空の並び（累計をそのまま増分にする）。 */
  readonly get: (sessionId: string) => readonly ModelTokenUsage[]
  readonly set: (sessionId: string, cumulative: readonly ModelTokenUsage[]) => void
}

export function createTokenUsageBaselines(): TokenUsageBaselines {
  const bySession = new Map<string, readonly ModelTokenUsage[]>()
  return {
    has: (sessionId) => bySession.has(sessionId),
    get: (sessionId) => bySession.get(sessionId) ?? [],
    set: (sessionId, cumulative) => {
      bySession.set(sessionId, cumulative)
    },
  }
}
