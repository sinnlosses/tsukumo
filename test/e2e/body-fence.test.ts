import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 旧い report の `body`（復元した型つきフェンスが図2・表1・注意 1・コード 2 としてメインビューに描かれる）
// 場面: `body-fence-view`
// 残す理由: 流れ（4.1）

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
