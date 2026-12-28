import { describe, expect, it } from "vitest"

import { addProject, removeProject } from "../../../../src/server/worktree/core/project-command.ts"
import {
  createProjectList,
  type SavedProject,
} from "../../../../src/server/worktree/core/project-list.ts"
import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"

/** 画面に出す理由の文。 */
const PROJECT_REFUSAL_REASON = {
  notAbsolute: "絶対パスか ~/ で始まるパスを入力する",
  missing: "そのディレクトリは無い",
  notWorktree: "git の作業ツリーの中でない",
  listed: "すでに一覧にある",
  unlisted: "一覧に無いプロジェクト",
  occupied: "セッションがあるあいだは外せない",
  creating: "作業ツリーを作っている最中は外せない",
  unsaved: "一覧を保存できなかった",
}

/** 作業ツリーの中のディレクトリと、その本体の作業ツリー。 */
const PROJECT_OF = new Map([
  ["/架空/ホーム/甲", "/架空/ホーム/甲"],
  ["/架空/ホーム/甲/src", "/架空/ホーム/甲"],
  ["/架空/甲-2", "/架空/ホーム/甲"],
])
const DIRECTORIES = new Set([...PROJECT_OF.keys(), "/架空/git の外"])

function start(saved: readonly SavedProject[] = [], options: { writable?: boolean } = {}) {
  let rows = saved
  const sessionCwds: string[] = []
  const activities = createWorktreeActivities()
  const projects = createProjectList({
    read: () => rows,
    write: (next) => {
      if (options.writable === false) {
        return false
      }
      rows = next
      return true
    },
    resolve: (cwd) => Promise.resolve(PROJECT_OF.get(cwd)),
    isExistingDirectory: (path) => Promise.resolve(DIRECTORIES.has(path)),
    now: () => 1,
  })
  return {
    projects,
    activities,
    sessionCwds,
    add: (input: string) =>
      addProject(input, {
        projects,
        home: "/架空/ホーム",
        isExistingDirectory: (path) => Promise.resolve(DIRECTORIES.has(path)),
        readProjectPath: (directory) => Promise.resolve(PROJECT_OF.get(directory)),
      }),
    remove: (path: string) =>
      removeProject(path, {
        projects,
        activities,
        sessionCwds: () => sessionCwds,
        resolve: (cwd) => Promise.resolve(PROJECT_OF.get(cwd)),
      }),
  }
}

const LISTED: readonly SavedProject[] = [{ path: "/架空/ホーム/甲", listed: true }]

describe("addProject", () => {
  it.each(["~/甲", "~/甲/src", "/架空/甲-2"])(
    "%s は本体の作業ツリーのパスで加える",
    async (input) => {
      const { add, projects } = start()

      expect(await add(input)).toEqual({ kind: "added", path: "/架空/ホーム/甲" })
      expect(await projects.listedPaths()).toEqual(["/架空/ホーム/甲"])
    },
  )

  it.each([
    { input: "甲", reason: PROJECT_REFUSAL_REASON.notAbsolute },
    { input: "/架空/無い", reason: PROJECT_REFUSAL_REASON.missing },
    { input: "/架空/git の外", reason: PROJECT_REFUSAL_REASON.notWorktree },
  ])("$input は断り、一覧を変えない", async ({ input, reason }) => {
    const { add, projects } = start()

    expect(await add(input)).toEqual({ kind: "refused", reason })
    expect(await projects.listedPaths()).toEqual([])
  })

  it("一覧にあるリポジトリと、保存できないときは断る", async () => {
    expect(await start(LISTED).add("/架空/甲-2")).toEqual({
      kind: "refused",
      reason: PROJECT_REFUSAL_REASON.listed,
    })
    expect(await start([], { writable: false }).add("~/甲")).toEqual({
      kind: "refused",
      reason: PROJECT_REFUSAL_REASON.unsaved,
    })
  })
})

describe("removeProject", () => {
  it("セッションの無いプロジェクトを外し、一覧に無いものは断る", async () => {
    const { remove, projects } = start(LISTED)

    expect(await remove("/架空/ホーム/甲")).toEqual({ kind: "removed" })
    expect(await projects.listedPaths()).toEqual([])
    expect(await remove("/架空/ホーム/甲")).toEqual({
      kind: "refused",
      reason: PROJECT_REFUSAL_REASON.unlisted,
    })
  })

  it.each([
    { name: "別の作業ツリーのセッション", cwd: "/架空/甲-2" },
    { name: "cwd の消えたセッション", cwd: "/架空/ホーム/甲/消えた" },
  ])("$name があるあいだは外さない", async ({ cwd }) => {
    const { remove, sessionCwds, projects } = start(LISTED)
    sessionCwds.push(cwd)

    expect(await remove("/架空/ホーム/甲")).toEqual({
      kind: "refused",
      reason: PROJECT_REFUSAL_REASON.occupied,
    })
    expect(await projects.listedPaths()).toEqual(["/架空/ホーム/甲"])
  })

  it("作業ツリーを作っている最中は外さない", async () => {
    const { remove, activities } = start(LISTED)
    activities.occupyForCreation("/架空/甲-3", { name: "甲-3", repository: "/架空/ホーム/甲" })

    expect(await remove("/架空/ホーム/甲")).toEqual({
      kind: "refused",
      reason: PROJECT_REFUSAL_REASON.creating,
    })
  })
})
