import type { E2eRegion } from "../../scripts/shared/e2e-watch.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// report の `body`（Markdown と型つきフェンス）がメインビューに描かれる。
// 疑似セッションの場面 `body-fence-view` が、図2・表1・注意 1・コード 2 を出す。

const ELAPSED_MS = 60_000

test.describe("body → メインビュー", () => {
  test("本文の型つきフェンスが図・表・注意・コードとして描かれる", async ({ run }) => {
    const room = await run.open({
      scenario: "body-fence-view",
      scene: "body-fence-view",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    await room.settleAndMatchPicked(ELAPSED_MS)
  })
})
