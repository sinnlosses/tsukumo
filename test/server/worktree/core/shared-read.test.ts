import { describe, expect, it } from "vitest"

import { shareRead } from "../../../../src/server/worktree/core/shared-read.ts"

describe("shareRead", () => {
  it("走っているあいだの要求は、要求のあとに始まる次の1回を分け合う", async () => {
    const reads: PromiseWithResolvers<string>[] = []
    const read = shareRead(() => {
      const pending = Promise.withResolvers<string>()
      reads.push(pending)
      return pending.promise
    })

    const first = read()
    const second = read()
    const third = read()
    expect(reads).toHaveLength(1)

    reads[0]?.resolve("1回目")
    expect(await first).toBe("1回目")
    reads[1]?.resolve("2回目")

    expect(await Promise.all([second, third])).toEqual(["2回目", "2回目"])
    expect(reads).toHaveLength(2)
  })

  it("失敗した読みのあとの要求は、読み直す", async () => {
    const replies = [Promise.reject(new Error("架空の失敗")), Promise.resolve("読めた")]
    const read = shareRead(() => replies.shift() ?? Promise.resolve("余分"))

    const first = read()
    const second = read()

    await expect(first).rejects.toThrow("架空の失敗")
    expect(await second).toBe("読めた")
  })
})
