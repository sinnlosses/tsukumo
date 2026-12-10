// 作業ディレクトリの git 管理下のファイルを列挙する（`git ls-files`）。
//
// 返すのはパスだけで、ファイルを開かない（入力欄の `@` 補完が要るのは名前だけ。取り込む情報を最小に保つ）。
// パスは `cwd` からの相対で、サブディレクトリで起動していればその下だけが並ぶ（利用者が打つパスと同じ基準になる）。
//
// git リポジトリでない・`git` が無い・時間がかかりすぎたときは空を返す（例外を投げない）。
// git リポジトリでないのは異常ではないので、ターミナルにも何も出さない。

import {
  EMPTY_REPOSITORY_FILE_LIST,
  type RepositoryFileList,
} from "../../../shared/repository/repository-file-list.ts"
import { fileStampOf } from "../../adapter/lib/file-stamp.ts"
import { runGit } from "./git.ts"

/**
 * 返す件数の上限。巨大なリポジトリでも応答の大きさを見切れる形にしておく（ブラウザ側は一覧を1回取ってから絞り込む）。
 * 超えた分は `git ls-files` の並び（パスの辞書順）の後ろから落とし、落とした件数を返す。
 */
const MAX_REPOSITORY_FILES = 20000

/**
 * git 管理下のファイルのパスを、`cwd` からの相対で返す。失敗したときは空。
 * `-z` で NUL 区切りにする（`git` は既定だと変わった名前を引用符で包んで書き換えるので、そのままではパスとして使えない）。
 */
export async function listRepositoryFiles(
  cwd: string,
  limit: number = MAX_REPOSITORY_FILES,
): Promise<RepositoryFileList> {
  const outcome = await runGit(cwd, ["ls-files", "-z"])
  if (outcome.kind !== "output") {
    return EMPTY_REPOSITORY_FILE_LIST
  }
  const paths = splitNulSeparated(outcome.stdout)
  return { paths: paths.slice(0, limit), omittedCount: Math.max(0, paths.length - limit) }
}

/** `git ls-files` が読む索引のファイルの刻印。索引が書き換わると変わる。git リポジトリでないときは `absent`。 */
export async function stampRepositoryIndex(cwd: string): Promise<string> {
  const outcome = await runGit(cwd, ["rev-parse", "--path-format=absolute", "--git-path", "index"])
  return outcome.kind === "output" ? fileStampOf(outcome.stdout.trim()) : "absent"
}

/** NUL 区切りの出力をパスの並びにする（末尾の NUL が作る空文字は落とす）。 */
function splitNulSeparated(output: string): readonly string[] {
  return output.split("\0").filter((path) => path !== "")
}
