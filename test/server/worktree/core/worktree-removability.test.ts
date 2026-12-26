import { describe, expect, it } from "vitest"

import {
  removalRefusalOf,
  withRemovable,
} from "../../../../src/server/worktree/core/worktree-removability.ts"
import type { WorktreeRepository } from "../../../../src/shared/worktree/worktree-list.ts"
import { fakeWorktreeRepository } from "../../../fixture/worktree-list.ts"

const WORKTREE = { path: "/架空/作業-2", branch: "作業-2" }

function repositoryOf(overrides: Partial<WorktreeRepository> = {}): WorktreeRepository {
  return fakeWorktreeRepository({
    worktrees: ["/架空/本体", WORKTREE.path].map((path) => ({ path, removable: false })),
    ...overrides,
  })
}

const refusalOf = (repository: WorktreeRepository, ownCheckout = "/架空/サーバ") =>
  removalRefusalOf(repository, WORKTREE, ownCheckout)

describe("removalRefusalOf", () => {
  it("本体・レーン・サーバ自身のチェックアウトのどれでもなければ断らない", () => {
    expect(refusalOf(repositoryOf())).toBeUndefined()
    expect(refusalOf(repositoryOf(), "/架空/作業-20")).toBeUndefined()
  })

  it("本体のチェックアウトとレーンの作業ツリーは断る", () => {
    const lane = { ...WORKTREE, lane: { task: "架空甲", state: "ACTIVE" as const } }

    expect(removalRefusalOf(repositoryOf(), { path: "/架空/本体" }, "/架空/サーバ")).toContain(
      "本体のチェックアウト",
    )
    expect(removalRefusalOf(repositoryOf(), lane, "/架空/サーバ")).toContain("架空甲")
  })

  it("レーンを読めないリポジトリでは、レーンでないと確かめられないので断る", () => {
    expect(refusalOf(repositoryOf({ lanesReadable: false }))).toContain("レーンを読めず")
  })

  it("tsukumo を起こしたチェックアウトは、中のディレクトリから起こしていても断る", () => {
    expect(refusalOf(repositoryOf(), "/架空/作業-2/入れ子")).toContain("tsukumo を起こした")
  })

  it("中に別の作業ツリーがあれば断る", () => {
    const nested = repositoryOf({
      worktrees: [WORKTREE.path, "/架空/作業-2/.worktrees/入れ子"].map((path) => ({
        path,
        removable: false,
      })),
    })

    expect(refusalOf(nested)).toContain("中に別の作業ツリー")
  })

  it("作っている最中は断り、作るのに失敗した記録だけなら断らない", () => {
    const creationOf = (state: WorktreeRepository["creations"][number]["state"]) =>
      repositoryOf({ creations: [{ id: 1, place: WORKTREE.path, name: "作業-2", state }] })

    expect(refusalOf(creationOf({ kind: "creating", step: "install" }))).toContain("作っている最中")
    expect(refusalOf(creationOf({ kind: "creation-failed", message: "架空" }))).toBeUndefined()
  })
})

describe("withRemovable", () => {
  it("作業ツリーごとに消せるかを載せる", () => {
    expect(
      withRemovable(repositoryOf(), "/架空/サーバ").worktrees.map(({ removable }) => removable),
    ).toEqual([false, true])
  })
})
