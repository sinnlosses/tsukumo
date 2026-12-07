import type { E2eRegion } from "../../scripts/shared/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// バックグラウンドタスク（docs/architecture/testing.md「E2E のシナリオの一覧」）。疑似セッションの場面
// `background-task-short` は、もとの `background-task`（再開まで12秒超）を再開まで数秒に
// 縮めた版——20秒級の場面を毎回待たずに、開始と再開の両方を1本の E2E の中で確かめられる
// ようにしてある。

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

/** `background-task-short` が再開後に2回目の `turn-finished` を流す回数（開始 + 再開）。 */
const RESUMED_TURN_FINISHED_OCCURRENCE = 2

test.describe("バックグラウンドタスク", () => {
  test("ターンが終わってもバックグラウンドタスクが帯に残り、背景の待ちが終わると turn-resumed で続きのターンが流れて消える", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "background-task-resumed",
      scene: "background-task-short",
      viewport: "wide",
      domRoots: ["work-strip", "turn-outline"],
    })

    await room.waitForEvent("turn-finished")
    const backgroundLine = room.page.locator(
      '[data-region="main"] [data-work-strip] [data-work-strip-now]',
      {
        hasText: "架空の短い待ち（2秒）",
      },
    )
    await backgroundLine.waitFor()

    await room.waitForEvent("turn-finished", RESUMED_TURN_FINISHED_OCCURRENCE)
    await room.settleAndMatchPicked(ELAPSED_MS)
    expect(await backgroundLine.count()).toBe(0)
  })
})
