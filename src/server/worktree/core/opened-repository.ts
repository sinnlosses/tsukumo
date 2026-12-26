// サーバの動作中に一度でもセッションを開いたリポジトリの覚え。
// 覚えるのは引いたリポジトリのパスで、開いていた作業ツリーを消しても、最後の1件を閉じても残る。

import { isDefined, unique } from "remeda"

export type OpenedRepositories = {
  /** セッションが加わった `cwd` のリポジトリを引き始める。 */
  readonly note: (cwd: string) => void
  /** 最初に加わった順のパス。リポジトリを引けていない `cwd` は引き直してから返す。 */
  readonly paths: () => Promise<readonly string[]>
}

/** `resolve` は `cwd` のリポジトリのパスを引く。git の外と失敗は undefined で、投げない。 */
export function createOpenedRepositories(
  resolve: (cwd: string) => Promise<string | undefined>,
): OpenedRepositories {
  const opened = new Map<string, Promise<string | undefined>>()

  const resolvedPath = async (
    cwd: string,
    resolving: Promise<string | undefined>,
  ): Promise<string | undefined> => {
    const path = await resolving
    if (path !== undefined) {
      return path
    }
    const again = resolve(cwd)
    opened.set(cwd, again)
    return again
  }

  return {
    note: (cwd) => {
      if (!opened.has(cwd)) {
        opened.set(cwd, resolve(cwd))
      }
    },
    paths: async () => {
      const paths = await Promise.all(
        [...opened].map(([cwd, resolving]) => resolvedPath(cwd, resolving)),
      )
      return unique(paths.filter(isDefined))
    },
  }
}
