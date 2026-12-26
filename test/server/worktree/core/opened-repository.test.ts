import { describe, expect, it } from "vitest"

import { createOpenedRepositories } from "../../../../src/server/worktree/core/opened-repository.ts"

describe("createOpenedRepositories", () => {
  it("引き終えた順でなく加わった順に、同じリポジトリを1つにまとめて返す", async () => {
    const resolvers = new Map<string, (path: string) => void>()
    const opened = createOpenedRepositories(
      (cwd) =>
        new Promise((resolve) => {
          resolvers.set(cwd, resolve)
        }),
    )
    opened.note("/架空/甲")
    opened.note("/架空/乙")
    opened.note("/架空/甲-2")
    resolvers.get("/架空/甲-2")?.("/架空/甲")
    resolvers.get("/架空/乙")?.("/架空/乙")
    resolvers.get("/架空/甲")?.("/架空/甲")

    expect(await opened.paths()).toEqual(["/架空/甲", "/架空/乙"])
  })

  it("引けたパスは cwd が消えても残り、引けなかった cwd は次の読みで引き直す", async () => {
    const repositoryOf = new Map([["/架空/甲-2", "/架空/甲"]])
    const opened = createOpenedRepositories((cwd) => Promise.resolve(repositoryOf.get(cwd)))
    opened.note("/架空/甲-2")
    opened.note("/架空/あとから init")
    expect(await opened.paths()).toEqual(["/架空/甲"])

    repositoryOf.delete("/架空/甲-2")
    repositoryOf.set("/架空/あとから init", "/架空/あとから init")

    expect(await opened.paths()).toEqual(["/架空/甲", "/架空/あとから init"])
  })
})
