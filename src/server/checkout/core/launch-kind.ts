// 起動した tsukumo が、常駐のサーバへの入口になるか、開発用のインスタンスになるかを決める。

import type { Config } from "../../core/config.ts"

const WORKTREE_LINE_PREFIX = "worktree "

export type LaunchKind =
  | { readonly kind: "resident-entry" }
  /** `notice` は、入口にするつもりだったのにできなかった理由。 */
  | { readonly kind: "development"; readonly notice?: string }

export function decideLaunchKind(launch: {
  /** `bin/tsukumo` から起動したか。 */
  readonly throughBin: boolean
  readonly driver: Config["driver"]["kind"]
  readonly devServer: boolean
  /** 自分のチェックアウトの根の実パス。 */
  readonly ownRoot: string
  /** 本体のチェックアウト（リポジトリの主の作業ツリー）の根の実パス。読めなければ無い。 */
  readonly mainRoot?: string
}): LaunchKind {
  if (!launch.throughBin || launch.driver === "fake" || launch.devServer) {
    return { kind: "development" }
  }
  if (launch.mainRoot === undefined) {
    return {
      kind: "development",
      notice:
        "git から本体のチェックアウトを読めないので、常駐のサーバを使わず開発用のインスタンスとして動かす",
    }
  }

  return launch.ownRoot === launch.mainRoot ? { kind: "resident-entry" } : { kind: "development" }
}

/** `git worktree list --porcelain -z` の出力から、作業ツリーの根の絶対パスを拾う。先頭が主の作業ツリー。 */
export function worktreeRootsOf(porcelain: string): readonly string[] {
  return porcelain
    .split("\0")
    .flatMap((line) =>
      line.startsWith(WORKTREE_LINE_PREFIX) ? [line.slice(WORKTREE_LINE_PREFIX.length)] : [],
    )
}
