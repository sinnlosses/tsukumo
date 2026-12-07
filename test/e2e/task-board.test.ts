import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { test } from "./room-fixture.ts"
import { openTaskBoardRoom } from "./task-room.ts"

export const WATCHED_REGIONS = ["task-board", "sidebar"] as const satisfies readonly E2eRegion[]

// 流れ: タスクのモーダル（「一覧を見る」で開き、段に分けた表の行を選んで本文を Markdown で描く）
// 場面: 名指し無し（`opening` のみ）。cwd の `FAKE_BEADS_ISSUES_PATH` に架空の課題を置く足場（`task-list` と同じ）
// 残す理由: 流れ（4.7）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("タスクのモーダル", () => {
  test("「一覧を見る」で開き、段に分けた表の進行中の行を選んで右に本文を Markdown で描く", async ({
    run,
  }) => {
    const room = await openTaskBoardRoom(run, "task-board-open", ["task-board"])
    await room.settleAndMatchPicked(ELAPSED_MS)
  })
})
