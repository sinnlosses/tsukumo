import { describe, expect, it } from "vitest"

import {
  createClaimedTaskMemory,
  type ClaimStamp,
} from "../../../../src/server/worktree/core/claimed-task-memory.ts"

const MINUTE_MS = 60_000

function stampAt(commit: string): ClaimStamp {
  return { kind: "present", stamp: { workspace: "/架空/.beads", commit } }
}

/** 印と時計を書き換えられる覚え。`read` は呼ばれた回数を数え、`tasks` を返す。 */
function scene() {
  const world: {
    stamp: ClaimStamp
    now: number
    tasks?: readonly string[]
    reads: number
  } = {
    stamp: stampAt("架空の印1"),
    now: 10 * MINUTE_MS,
    tasks: ["架空のタスク"],
    reads: 0,
  }
  const memory = createClaimedTaskMemory({
    createStampReader: () => () => Promise.resolve(world.stamp),
    now: () => world.now,
  })
  const read = (): Promise<readonly string[] | undefined> =>
    memory("/架空/作業ツリー", () => {
      world.reads += 1
      return Promise.resolve(world.tasks)
    })
  return { world, read }
}

describe("createClaimedTaskMemory", () => {
  it.each([
    { name: "印が同じで5分ちょうど", commit: "架空の印1", elapsed: 5 * MINUTE_MS, reads: 1 },
    { name: "印が同じで5分を超える", commit: "架空の印1", elapsed: 5 * MINUTE_MS + 1, reads: 2 },
    { name: "印が同じで時計が戻った", commit: "架空の印1", elapsed: -1, reads: 2 },
    { name: "印が違う", commit: "架空の印2", elapsed: MINUTE_MS, reads: 2 },
  ])("$name とき、2回目までの読みは $reads 回", async ({ commit, elapsed, reads }) => {
    const { world, read } = scene()
    expect(await read()).toEqual(["架空のタスク"])

    world.stamp = stampAt(commit)
    world.now += elapsed

    expect(await read()).toEqual(["架空のタスク"])
    expect(world.reads).toBe(reads)
  })

  it.each([
    { name: "印が読めない", stamp: { kind: "present" } as const },
    { name: ".beads が無い", stamp: { kind: "missing" } as const },
  ])("覚えがあっても$name ときは毎回読み、覚えを書き換えない", async ({ stamp }) => {
    const { world, read } = scene()
    await read()

    world.stamp = stamp
    world.tasks = ["架空の次のタスク"]
    expect(await read()).toEqual(["架空の次のタスク"])
    world.tasks = ["架空のさらに次のタスク"]
    expect(await read()).toEqual(["架空のさらに次のタスク"])
    expect(world.reads).toBe(3)

    world.stamp = stampAt("架空の印1")
    expect(await read()).toEqual(["架空のタスク"])
    expect(world.reads).toBe(3)
  })

  it("時間切れの読みは覚えず、同じ印でも読み直す", async () => {
    const { world, read } = scene()
    delete world.tasks
    expect(await read()).toBeUndefined()

    world.tasks = ["架空のタスク"]

    expect(await read()).toEqual(["架空のタスク"])
    expect(world.reads).toBe(2)
  })
})
