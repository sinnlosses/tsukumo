// ファイルごとの件数を凍結した台帳と実数を照らし、食い違いを1件1行の文にする、という概念1つを持つ。

import { unique } from "remeda"

/** 件数が増えたとき・減ったときに、次にすることを伝える文。 */
export type LedgerHints = { readonly increased: string; readonly decreased: string }

/**
 * 実数と台帳の件数が違うパスを、パスの順に1行ずつ返す。
 * 増えたものは新しい記述、減ったものは台帳の減らし忘れ。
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
      if (actualCount === frozenCount) {
        return []
      }
      const hint = actualCount > frozenCount ? hints.increased : hints.decreased
      return [`${path}: 凍結 ${frozenCount} 件 → 実際 ${actualCount} 件（${hint}）`]
    })
}
