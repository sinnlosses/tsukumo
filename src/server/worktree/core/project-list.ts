// プロジェクト（一覧に加えた git のリポジトリ）の記録。覚えるのは本体の作業ツリーのパス。
// 開いていた作業ツリーを消しても、最後のセッションを閉じても残る。
//
// 手元に写しを持たず、変えるたびに保存先を読み直して待たずに丸ごと書く。
// 起こし直しで前後のサーバが重なるあいだも、後の書き手は先の変更を読んでから書く。

import { sortBy } from "remeda"

/** 保存する1件。`removedAt` は一覧から外した時刻（エポックミリ秒）で、外していない件には無い。 */
export type SavedProject = {
  readonly path: string
  readonly listed: boolean
  readonly removedAt?: number
}

const RECENT_PROJECT_LIMIT = 10

export type ProjectListPorts = {
  /** 保存した行を、加えた順で返す。投げない。 */
  readonly read: () => readonly SavedProject[]
  /** 全部の行を書き、書けたかを返す。投げない。 */
  readonly write: (rows: readonly SavedProject[]) => boolean
  /** `cwd` のリポジトリのパスを引く。git の外と失敗は undefined で、投げない。 */
  readonly resolve: (cwd: string) => Promise<string | undefined>
  /** 投げない。 */
  readonly isExistingDirectory: (path: string) => Promise<boolean>
  readonly now: () => number
}

export type ProjectList = {
  /** セッションのある `cwd` のリポジトリを引いて一覧に加える。外した件は末尾に戻す。 */
  readonly note: (cwd: string) => void
  /**
   * 一覧に出す件のパス。加えた順で、パスが無い件は出さない（記録は残す）。
   * リポジトリを引けていない `cwd` は引き直してから返す。
   */
  readonly listedPaths: () => Promise<readonly string[]>
  /** リポジトリのパス `path` を一覧の末尾に加える。 */
  readonly add: (path: string) => Promise<"added" | "listed" | "unsaved">
  /** `refusalOf` が理由を返したら外さない。確かめてから書くまで、ほかの変更は挟まらない。 */
  readonly remove: (
    path: string,
    refusalOf: () => Promise<string | undefined>,
  ) => Promise<
    | { readonly kind: "removed" | "unlisted" | "unsaved" }
    | { readonly kind: "refused"; readonly reason: string }
  >
  /** 外した件のうちパスのある件を、新しく外した順に10件まで返す。 */
  readonly recentPaths: () => Promise<readonly string[]>
}

export function createProjectList(ports: ProjectListPorts): ProjectList {
  const unresolved = new Set<string>()
  // 引き終えた順でなく、頼まれた順に当てるための列。
  let queue: Promise<unknown> = Promise.resolve()

  const enqueue = <T>(step: () => T | Promise<T>): Promise<T> => {
    const result = queue.then(step)
    queue = result
    return result
  }

  const enlist = (path: string): "added" | "listed" | "unsaved" => {
    const rows = ports.read()
    if (rows.some((row) => row.path === path && row.listed)) {
      return "listed"
    }
    const others = rows.filter((row) => row.path !== path)
    return ports.write([...others, { path, listed: true }]) ? "added" : "unsaved"
  }

  const note = (cwd: string): void => {
    unresolved.delete(cwd)
    const resolving = ports.resolve(cwd)
    void enqueue(async () => {
      const path = await resolving
      if (path === undefined) {
        unresolved.add(cwd)
        return
      }
      enlist(path)
    })
  }

  const existingPaths = async (rows: readonly SavedProject[]): Promise<readonly string[]> => {
    const exists = await Promise.all(rows.map(({ path }) => ports.isExistingDirectory(path)))
    return rows.filter((_, index) => exists[index] === true).map(({ path }) => path)
  }

  return {
    note,
    listedPaths: async () => {
      await queue
      for (const cwd of unresolved) {
        note(cwd)
      }
      await queue
      return existingPaths(ports.read().filter((row) => row.listed))
    },
    add: (path) => enqueue(() => enlist(path)),
    remove: (path, refusalOf) =>
      enqueue(async () => {
        const reason = await refusalOf()
        if (reason !== undefined) {
          return { kind: "refused", reason } as const
        }
        const rows = ports.read()
        if (!rows.some((row) => row.path === path && row.listed)) {
          return { kind: "unlisted" } as const
        }
        const removed = { path, listed: false, removedAt: ports.now() }
        const written = ports.write(rows.map((row) => (row.path === path ? removed : row)))
        return { kind: written ? "removed" : "unsaved" } as const
      }),
    recentPaths: async () => {
      await queue
      const removed = ports.read().filter((row) => !row.listed)
      const paths = await existingPaths(sortBy(removed, [(row) => row.removedAt ?? 0, "desc"]))
      return paths.slice(0, RECENT_PROJECT_LIMIT)
    },
  }
}
