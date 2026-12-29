// 文書の検査が読む対象のファイルを、リポジトリ直下からの相対パスで列挙する、という概念1つを持つ。

import { type Dirent, globSync } from "node:fs"
import { join, relative, sep } from "node:path"

import { queryGit } from "../../shared/git-query.ts"

// 親が何であっても（ドットで始まる親の下も含めて）、この名前のディレクトリの中は読まない。
const SKIPPED_DIRECTORY_NAMES = new Set(["node_modules", "dist", ".git", "vendor"])

// リポジトリ直下からの相対パスで指すディレクトリ。
const SKIPPED_RELATIVE_DIRECTORIES = ["test/e2e/output"]

/**
 * `root` 以下の読む対象のファイルを、`root` からの相対パスで返す（シンボリックリンクは辿らない）。
 * 画像などと、git が無視するファイルは読まない。`git add` の前の新しいファイルは読む。
 * `**` は `.` で始まるディレクトリに降りないので、その下を別のパターンで足す。
 */
export function listSourcePaths(root: string): string[] {
  const ignoredPaths = readIgnoredPaths(root)
  const skipped = (entry: Dirent): boolean => {
    const path = relative(root, join(entry.parentPath, entry.name))
    return (
      ignoredPaths.has(path) ||
      path.split(sep).some((segment) => SKIPPED_DIRECTORY_NAMES.has(segment)) ||
      SKIPPED_RELATIVE_DIRECTORIES.some(
        (directory) => path === directory || path.startsWith(directory + sep),
      )
    )
  }
  return ["**/{*,.*}.{ts,tsx,css,md,json,html}", "**/.*/**/{*,.*}.{ts,tsx,css,md,json,html}"]
    .flatMap((pattern) =>
      globSync(pattern, { cwd: root, exclude: skipped, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(root, join(entry.parentPath, entry.name))),
    )
    .toSorted()
}

/** git が無視するファイルとディレクトリ。丸ごと無視するディレクトリは、中を並べずに1つで返す。`root` が git の外なら空。 */
function readIgnoredPaths(root: string): ReadonlySet<string> {
  const listed = queryGit(root, [
    "ls-files",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--directory",
    "-z",
  ])
  return new Set((listed ?? "").split("\0").map((path) => path.replace(/\/$/u, "")))
}
