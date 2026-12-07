// 変えたファイルのパスを本文に文字列で含むテストを列挙する、という概念1つを持つ。
// `vitest related` は import しか辿らず、ファイルを文字列のパスで読むテストを選ばない。

import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"

/**
 * `root` の `test/` の下で、`changedPaths` のうちテストファイルでないもののどれかを本文に部分文字列で含むテストの `root` 相対のパス。
 * `changedPaths` はリポジトリ相対のパスだけを受け、そこに挙がるテストは返さない。
 */
export function listPathLiteralTests(
  root: string,
  changedPaths: readonly string[],
): readonly string[] {
  const needles = changedPaths.filter((path) => !/\.test\.tsx?$/.test(path))
  if (needles.length === 0) {
    return []
  }
  return globSync("test/**/*.test.{ts,tsx}", { cwd: root })
    .toSorted()
    .filter((path) => !changedPaths.includes(path))
    .filter((path) => {
      const body = readFileSync(join(root, path), "utf8")
      return needles.some((needle) => body.includes(needle))
    })
}
