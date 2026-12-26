// ファイルごとの件数を凍結した例外リストと実数を照らし、増えた分を1件1行の文にする、という概念1つを持つ。
// 減った分は `pnpm run format` が例外リストの件数を下げる（`lowerFrozenCounts`）ので、ここでは落とさない。

import { unique } from "remeda"

/** 件数が増えたとき、次にすることを伝える文。 */
export type LedgerHints = { readonly increased: string }

/**
 * 実数が例外リストの件数を超えたパスを、パスの順に1行ずつ返す。新しい記述か、例外リストに無いファイル。
 */
export function describeLedgerDrifts(
  actual: Readonly<Record<string, number>>,
  frozen: Readonly<Record<string, number>>,
  hints: LedgerHints,
): string[] {
  return unique([...Object.keys(actual), ...Object.keys(frozen)])
    .toSorted()
    .flatMap((path) => {
      const actualCount = actual[path] ?? 0
      const frozenCount = frozen[path] ?? 0
      return actualCount > frozenCount
        ? [`${path}: 凍結 ${frozenCount} 件 → 実際 ${actualCount} 件（${hints.increased}）`]
        : []
    })
}
