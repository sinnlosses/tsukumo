import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import {
  readProjectPath,
  readRepositoryPath,
  readWorktreeList,
} from "../../../../src/server/worktree/adapter/worktree-read.ts"
import type { WorktreeCreation } from "../../../../src/shared/worktree/worktree-creation.ts"
import { git, initGitRepository } from "../../../fixture/git-repository.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("worktree-read")

let root = ""
let main = ""
let second = ""

beforeEach(async () => {
  root = realpathSync(tempDir())
  main = join(root, "本体")
  second = join(root, "作業-2")
  await initGitRepository(main)
  await git(main, "commit", "--quiet", "--allow-empty", "-m", "架空の頭")
  await git(main, "worktree", "add", "--quiet", "-b", "作業-2", second)
})

/** `tw` の代わりに `lines` を印字して `exitCode` で終わるスクリプトを置き、そのパスを返す。 */
function fakeTw(lines: readonly string[], exitCode = 0): string {
  const path = join(root, "tw")
  const output = join(root, "tw-output")
  writeFileSync(output, `${lines.join("\n")}\n`)
  writeFileSync(path, `#!/bin/sh\ncat "${output}"\nexit ${String(exitCode)}\n`, { mode: 0o755 })
  return path
}

const tools = (tw: string) => ({ tw, env: { PATH: "/usr/bin:/bin" } })

const CREATION: WorktreeCreation = {
  id: 1,
  place: "/架空/作業-3",
  name: "作業-3",
  state: { kind: "creating", step: "add" },
}

const FACTS = { creationsOf: () => [], ownCheckout: "/架空/サーバ", home: "/架空のホーム" }

describe("readRepositoryPath", () => {
  it("作業ツリーのどこからでも本体のチェックアウトを引き、git の外は引けない", async () => {
    mkdirSync(join(second, "src"))

    expect(await readRepositoryPath(join(second, "src"))).toBe(main)
    expect(await readRepositoryPath(root)).toBeUndefined()
  })

  it("サブモジュールの中は、git の内部ディレクトリを返さず引けない", async () => {
    const submodule = join(main, "部品")
    await git(
      main,
      "-c",
      "protocol.file.allow=always",
      "submodule",
      "add",
      "--quiet",
      second,
      "部品",
    )

    expect(await readRepositoryPath(submodule)).toBeUndefined()
    expect(await readProjectPath(submodule)).toBeUndefined()
    expect(await readProjectPath(main)).toBe(main)
  })

  it("bare の本体に付いた作業ツリーは、本体は引けるがプロジェクトにはできない", async () => {
    const bare = join(root, "bare.git")
    const attached = join(root, "bare-作業")
    await git(root, "clone", "--quiet", "--bare", main, bare)
    await git(bare, "worktree", "add", "--quiet", attached, "main")

    expect(await readRepositoryPath(attached)).toBe(bare)
    expect(await readProjectPath(attached)).toBeUndefined()
  })
})

describe("readWorktreeList", () => {
  it("symlink 越しの cwd も作業ツリーに当て、レーンを起点の直後に置く", async () => {
    const lane = join(root, "lane-1")
    await git(main, "worktree", "add", "--quiet", "-b", "lane-1", lane)
    const linked = join(root, "別名")
    symlinkSync(second, linked)
    const tw = fakeTw([["LANE", "架空甲", "ACTIVE", lane, main].join("\t")])

    const list = await readWorktreeList(
      [main],
      [
        { slot: checkedSessionSlot(1), cwd: linked },
        { slot: checkedSessionSlot(2), cwd: root },
      ],
      tools(tw),
      { ...FACTS, creationsOf: (repository) => (repository === main ? [CREATION] : []) },
    )

    expect(list).toEqual({
      home: "/架空のホーム",
      repositories: [
        {
          name: "本体",
          path: main,
          worktrees: [
            { path: main, branch: "main", removable: false },
            {
              path: lane,
              branch: "lane-1",
              lane: { task: "架空甲", state: "ACTIVE" },
              removable: false,
            },
            { path: second, branch: "作業-2", removable: true },
          ],
          lanesReadable: true,
          creations: [CREATION],
        },
      ],
      placements: [{ slot: 1, worktree: second }, { slot: 2 }],
    })
  })

  it.each([
    { name: "tw が無い", tw: () => join(root, "無い-tw"), lanesReadable: true },
    {
      name: "tw がそのリポジトリを知らない",
      tw: () => fakeTw(["MISSING"], 6),
      lanesReadable: true,
    },
    { name: "tw が失敗した", tw: () => fakeTw(["架空の失敗"], 1), lanesReadable: false },
  ])("$name とき、作業ツリーは並べて lanesReadable を $lanesReadable にする", async (scene) => {
    const list = await readWorktreeList([main], [], tools(scene.tw()), FACTS)

    expect(list.repositories).toMatchObject([
      {
        worktrees: [{ path: main }, { path: second, removable: scene.lanesReadable }],
        lanesReadable: scene.lanesReadable,
      },
    ])
  })

  it("サーバ自身のチェックアウトの作業ツリーは消せない", async () => {
    const list = await readWorktreeList([main], [], tools(join(root, "無い-tw")), {
      ...FACTS,
      ownCheckout: second,
    })

    expect(list.repositories).toMatchObject([
      { worktrees: [{ path: main }, { path: second, removable: false }] },
    ])
  })

  it("読めないリポジトリは作業ツリーを空にし、ほかのリポジトリは返す", async () => {
    const list = await readWorktreeList(
      [join(root, "消えた"), main],
      [],
      tools(join(root, "無い-tw")),
      FACTS,
    )

    expect(list.repositories).toMatchObject([
      { name: "消えた", worktrees: [] },
      { name: "本体", worktrees: [{ path: main }, { path: second }] },
    ])
  })
})
