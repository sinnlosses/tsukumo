import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { withoutComments } from "./comment-line.ts"
import { listSourceFiles } from "./source-file.ts"

// CI（`.github/workflows/ci.yml`）が用意する外部コマンド。`git` は `actions/checkout`、
// `node`・`pnpm` は `jdx/mise-action`、`bd` は版を固定して入れるフェーズが用意する。
// ここに足すときは、ci.yml にもそのコマンドを入れるフェーズを足す。
const CI_AVAILABLE_COMMANDS: ReadonlySet<string> = new Set(["git", "node", "pnpm", "bd"])

const TEST_ROOT = `${REPOSITORY_ROOT}/test`

describe("テストが起こす外部コマンド", () => {
  it("test/ が子プロセスで起こすコマンドは、CI が用意する一覧に入っている", () => {
    const offenders = listSourceFiles(TEST_ROOT).flatMap((relPath) =>
      subprocessCommandsOf(withoutComments(readFileSync(`${TEST_ROOT}/${relPath}`, "utf8")))
        .filter((command) => !CI_AVAILABLE_COMMANDS.has(command))
        .map((command) => `test/${relPath}（${command}）`),
    )

    expect(offenders).toEqual([])
  })
})

/** `spawn(` / `runSubprocess(` / `runSubprocessOrThrow(` の最初の引数が文字列リテラルなら拾う。 */
function subprocessCommandsOf(content: string): readonly string[] {
  const matches = content.matchAll(
    /\b(?:spawn|runSubprocess|runSubprocessOrThrow)\(\s*["']([^"']+)["']/g,
  )
  return [...matches].flatMap(([, command]) => command ?? [])
}
