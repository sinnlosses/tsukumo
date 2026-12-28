import { describe, expect, it } from "vitest"

import {
  createProjectList,
  type SavedProject,
} from "../../../../src/server/worktree/core/project-list.ts"

function start(
  saved: readonly SavedProject[] = [],
  resolve: (cwd: string) => Promise<string | undefined> = (cwd) => Promise.resolve(cwd),
) {
  let rows = saved
  let clock = 0
  const written: (readonly SavedProject[])[] = []
  const missing = new Set<string>()
  const projects = createProjectList({
    read: () => rows,
    write: (next) => {
      rows = next
      written.push(next)
      return true
    },
    resolve,
    isExistingDirectory: (path) => Promise.resolve(!missing.has(path)),
    now: () => ++clock,
  })
  return { projects, written, missing }
}

describe("createProjectList", () => {
  it("引き終えた順でなく頼まれた順に、同じリポジトリを1つにまとめて加える", async () => {
    const resolvers = new Map<string, (path: string) => void>()
    const { projects, written } = start(
      [],
      (cwd) =>
        new Promise((resolve) => {
          resolvers.set(cwd, resolve)
        }),
    )
    projects.note("/架空/甲")
    projects.note("/架空/乙")
    projects.note("/架空/甲-2")
    resolvers.get("/架空/甲-2")?.("/架空/甲")
    resolvers.get("/架空/乙")?.("/架空/乙")
    resolvers.get("/架空/甲")?.("/架空/甲")

    expect(await projects.listedPaths()).toEqual(["/架空/甲", "/架空/乙"])
    expect(written.at(-1)).toEqual([
      { path: "/架空/甲", listed: true },
      { path: "/架空/乙", listed: true },
    ])
  })

  it("引けなかった cwd は次の読みで引き直す", async () => {
    const repositoryOf = new Map<string, string>()
    const { projects } = start([], (cwd) => Promise.resolve(repositoryOf.get(cwd)))
    projects.note("/架空/あとから init")
    expect(await projects.listedPaths()).toEqual([])

    repositoryOf.set("/架空/あとから init", "/架空/あとから init")

    expect(await projects.listedPaths()).toEqual(["/架空/あとから init"])
  })

  it("読み戻した件は、パスが無いあいだは出さずに記録に残し、戻れば同じ順で出る", async () => {
    const { projects, written, missing } = start([
      { path: "/架空/甲", listed: true },
      { path: "/架空/乙", listed: true },
    ])
    missing.add("/架空/甲")

    expect(await projects.listedPaths()).toEqual(["/架空/乙"])
    missing.clear()

    expect(await projects.listedPaths()).toEqual(["/架空/甲", "/架空/乙"])
    expect(written).toEqual([])
  })

  it("外した件は出さず、セッションのある cwd を受けると末尾に戻す", async () => {
    const { projects, written } = start([
      { path: "/架空/甲", listed: false, removedAt: 1 },
      { path: "/架空/乙", listed: true },
    ])
    expect(await projects.listedPaths()).toEqual(["/架空/乙"])

    projects.note("/架空/甲")

    expect(await projects.listedPaths()).toEqual(["/架空/乙", "/架空/甲"])
    expect(written.at(-1)).toEqual([
      { path: "/架空/乙", listed: true },
      { path: "/架空/甲", listed: true },
    ])
  })

  it("最近のプロジェクトは、外してパスのある件を新しく外した順に10件まで返す", async () => {
    const paths = Array.from({ length: 12 }, (_, index) => `/架空/${String(index)}`)
    const { projects, missing } = start(paths.map((path) => ({ path, listed: true })))
    for (const path of paths) {
      await projects.remove(path, () => Promise.resolve(undefined))
    }
    missing.add("/架空/11")

    expect(await projects.recentPaths()).toEqual(paths.slice(1, 11).toReversed())
  })
})
