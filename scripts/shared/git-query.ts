// git への問い合わせを1回打つ、という概念1つを持つ。答えが取れなければ undefined に畳むか、共通ディレクトリだけ例外に畳む。`git` だけを呼ぶ。

import { execFile, execFileSync } from "node:child_process"

const COMMON_DIRECTORY_ARGS = ["rev-parse", "--path-format=absolute", "--git-common-dir"] as const

/** `timeoutMs` を省くと待つ時間に上限を置かない。 */
type GitQueryOptions = {
  readonly timeoutMs?: number
}

/** `cwd` で git を打って stdout を返す。失敗・時間切れは undefined（stderr は捨てる）。 */
export function queryGit(
  cwd: string,
  args: readonly string[],
  options: GitQueryOptions = {},
): string | undefined {
  try {
    return execFileSync("git", [...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      ...(options.timeoutMs === undefined ? {} : { timeout: options.timeoutMs }),
    })
  } catch {
    return undefined
  }
}

/** `queryGit` の非同期版。待つあいだ常駐プロセスのイベントループを止めない。 */
export function queryGitAsync(
  cwd: string,
  args: readonly string[],
  options: GitQueryOptions = {},
): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      execFile(
        "git",
        [...args],
        {
          cwd,
          encoding: "utf8",
          ...(options.timeoutMs === undefined ? {} : { timeout: options.timeoutMs }),
        },
        (error, stdout) => {
          resolve(error === null ? stdout : undefined)
        },
      )
    } catch {
      // git を起こせないときは、答えなしとして返す
      resolve(undefined)
    }
  })
}

/** `cwd` から見た git の共通ディレクトリの絶対パス。git で引けなければ undefined。 */
export function queryGitCommonDirectory(
  cwd: string,
  options: GitQueryOptions = {},
): string | undefined {
  return queryGit(cwd, COMMON_DIRECTORY_ARGS, options)?.trim()
}

/** `cwd` から見た git の共通ディレクトリの絶対パス。git で引けなければ例外を投げる。 */
export function readGitCommonDirectory(cwd: string): string {
  const directory = queryGitCommonDirectory(cwd)
  if (directory === undefined) {
    throw new Error(`git ${COMMON_DIRECTORY_ARGS.join(" ")} が失敗した`)
  }
  return directory
}
