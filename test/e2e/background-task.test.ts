import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: バックグラウンドタスク（ターンが終わっても残り、再開で続きのターンが流れて消える）
// 場面: `background-task-short`（長い版 `background-task` は再開まで 12 秒超。
//   再開まで数秒に縮めた版で、開始と再開の両方を1本の中で確かめる）
// 残す理由: 流れ（4.1）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

/** `background-task-short` が再開後に2回目の `turn-finished` を流す回数（開始 + 再開）。 */
const RESUMED_TURN_FINISHED_OCCURRENCE = 2

test.describe("バックグラウンドタスク", () => {
  test("ターンが終わってもバックグラウンドタスクが帯に残り、バックグラウンドの待ちが終わると turn-resumed で続きのターンが流れて消える", async ({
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
