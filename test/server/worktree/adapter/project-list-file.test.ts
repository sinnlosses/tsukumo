// 保存したファイルからの起動し直しを、本物の `git` のリポジトリで見る。

import { readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import { isExistingDirectory } from "../../../../src/server/resident/adapter/existing-directory.ts"
import {
  readSavedProjects,
  writeSavedProjects,
} from "../../../../src/server/worktree/adapter/project-list-file.ts"
import { readCreationChoices } from "../../../../src/server/worktree/adapter/worktree-creation.ts"
import {
  readProjectPath,
  readRepositoryPath,
  readWorktreeList,
} from "../../../../src/server/worktree/adapter/worktree-read.ts"
import { createProjectList } from "../../../../src/server/worktree/core/project-list.ts"
import { occupySessionPlace } from "../../../../src/server/worktree/core/session-opening.ts"
import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"
import { git, initGitRepository } from "../../../fixture/git-repository.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("project-list")

let root = ""
let file = ""
let main = ""

beforeEach(async () => {
  root = realpathSync(tempDir())
  file = join(root, "home", "project-list.json")
  main = join(root, "本体")
  await initGitRepository(main)
  await git(main, "commit", "--quiet", "--allow-empty", "-m", "架空の頭")
})

/** 書けなかったらテストを落とす。 */
const failOnWriteError = (error: unknown): never => expect.unreachable(String(error))

/** 保存先を読み書きする記録を起こす。起こすたびにサーバの起動し直しに当たる。 */
function start() {
  return createProjectList({
    read: () => readSavedProjects(file),
    write: (rows) => writeSavedProjects(rows, failOnWriteError, file),
    resolve: readRepositoryPath,
    isExistingDirectory,
    now: () => 1,
  })
}

async function repositoriesOf(paths: readonly string[]) {
  const list = await readWorktreeList(
    paths,
    [],
    { tw: join(root, "無い-tw"), env: { PATH: "/usr/bin:/bin" } },
    { creationsOf: () => [], ownCheckout: "/架空/サーバ", home: "/架空のホーム" },
  )
  return list.repositories
}

/** `cwd` へのセッションの追加の受け付け。開いているセッションは無い。 */
async function openingAt(cwd: string) {
  const occupation = await occupySessionPlace(cwd, {
    activities: createWorktreeActivities(),
    isOpened: () => false,
    readRepositories: async () => repositoriesOf(await start().listedPaths()),
    workplaceAt: (accepted) => accepted,
    realPathOf: (path) => Promise.resolve(path),
  })
  return occupation.kind
}

describe("プロジェクトの記録の読み書き", () => {
  it("起こし直しても残り、同じリポジトリの別の作業ツリーは1件にする", async () => {
    const second = join(root, "作業-2")
    await git(main, "worktree", "add", "--quiet", "-b", "作業-2", second)
    const projects = start()
    projects.note(second)
    projects.note(main)
    expect(await projects.listedPaths()).toEqual([main])

    expect(await start().listedPaths()).toEqual([main])
    expect(statSync(file).mode & 0o777).toBe(0o600)
  })

  it("ファイルが無い・壊れているときは空で始め、次の書き込みで作り直す", async () => {
    expect(await start().listedPaths()).toEqual([])
    writeSavedProjects([], failOnWriteError, file)
    writeFileSync(file, "{壊れた")

    const projects = start()
    expect(await projects.listedPaths()).toEqual([])
    projects.note(main)
    await projects.listedPaths()

    expect(readSavedProjects(file)).toEqual([{ path: main, listed: true }])
  })

  it("読めない行だけを飛ばし、同じパスは先の行を採る", () => {
    writeSavedProjects([], failOnWriteError, file)
    writeFileSync(
      file,
      JSON.stringify({
        projects: [
          { path: "相対" },
          3,
          { path: "/架空/甲", removedAt: "壊れた欄" },
          { path: "/架空/甲", listed: false },
        ],
      }),
    )

    expect(readSavedProjects(file)).toEqual([{ path: "/架空/甲", listed: true }])
  })

  it("パスが消えた件は出さず、git のリポジトリでなくなった件は作業ツリーが空で出る", async () => {
    const gone = join(root, "消す")
    await initGitRepository(gone)
    const projects = start()
    projects.note(gone)
    projects.note(main)
    await projects.listedPaths()

    rmSync(gone, { recursive: true, force: true })
    rmSync(join(main, ".git"), { recursive: true, force: true })
    const repositories = await repositoriesOf(await start().listedPaths())

    expect(repositories.map(({ path, worktrees }) => ({ path, worktrees }))).toEqual([
      { path: main, worktrees: [] },
    ])
    expect(readSavedProjects(file).map(({ path }) => path)).toEqual([gone, main])
  })

  it("開いたことのないプロジェクトは、加えると作業ツリーを作る元とセッションの追加先になる", async () => {
    expect(await openingAt(main)).toBe("refused")

    await start().add((await readProjectPath(main)) ?? "")

    expect(await openingAt(main)).toBe("occupied")
    const choices = await readCreationChoices(await repositoriesOf(await start().listedPaths()))
    expect(choices.map(({ repository }) => repository.path)).toEqual([main])
    expect(await openingAt(join(root, "無い"))).toBe("refused")
  })

  it("外してもリポジトリのファイルと作業ツリーは変わらない", async () => {
    const second = join(root, "作業-2")
    await git(main, "worktree", "add", "--quiet", "-b", "作業-2", second)
    writeFileSync(join(second, "架空.txt"), "架空の中身\n")
    const projects = start()
    await projects.add(main)

    await projects.remove(main, () => Promise.resolve(undefined))

    expect(readFileSync(join(second, "架空.txt"), "utf8")).toBe("架空の中身\n")
    expect((await repositoriesOf([main]))[0]?.worktrees.map(({ path }) => path)).toEqual([
      main,
      second,
    ])
  })
})
