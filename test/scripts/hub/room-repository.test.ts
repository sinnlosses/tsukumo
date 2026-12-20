// 使い捨ての git リポジトリを作り、部屋の cwd からリポジトリを読む。

import { realpathSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import { readRoomRepository } from "../../../scripts/hub/room-repository.ts"
import { git, initGitRepository } from "../../fixture/git-repository.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const dir = useTempDir("room-repository")

/** macOS の一時ディレクトリは `/private` を経るので、git の答えとそろえる。 */
async function createRepository(): Promise<{
  readonly base: string
  readonly checkout: string
  readonly worktree: string
}> {
  const base = realpathSync(dir())
  const checkout = join(base, "alpha")
  const worktree = join(base, "alpha-lane")
  await initGitRepository(checkout)
  await git(checkout, "commit", "--quiet", "--allow-empty", "-m", "架空のコミット")
  await git(checkout, "worktree", "add", "--quiet", worktree)
  return { base, checkout, worktree }
}

describe("readRoomRepository", () => {
  test("本体のチェックアウトと作業ツリーは同じリポジトリになり、ホームの下のパスは ~ で始まる", async () => {
    const { base, checkout, worktree } = await createRepository()
    const expected = { name: "alpha", path: "~/alpha" }

    expect(readRoomRepository(checkout, base)).toEqual(expected)
    expect(readRoomRepository(worktree, base)).toEqual(expected)
  })

  test("ホームの外のリポジトリは根の絶対パスのまま", async () => {
    const { checkout } = await createRepository()

    expect(readRoomRepository(checkout, "/架空のホーム")).toEqual({ name: "alpha", path: checkout })
  })

  test("git の外と無いディレクトリは undefined", () => {
    const base = realpathSync(dir())

    expect(readRoomRepository(base, base)).toBeUndefined()
    expect(readRoomRepository(join(base, "missing"), base)).toBeUndefined()
  })
})
