import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { test } from "./room-fixture.ts"
import { openReportTaskRoom } from "./task-room.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: タスクの作業のレポート〔`report` の `task`〕の結論部（タスク見出し行・見出し・広い画面では終わり方のバッジが出ない）
// 場面: `report-task-finished`（架空のタスクを終えた終わり方で閉じる）。場面のあとに cwd の `FAKE_BEADS_ISSUES_PATH` に架空の課題を置く足場
// 残す理由: 流れ（4.1）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("タスクの作業のレポートの結論部", () => {
  test("タスク見出し行（ラベル・タスクID）と作業の名前の見出しが結論の上に出て、広い画面では終わり方のバッジが出ない", async ({
    run,
  }) => {
    const room = await openReportTaskRoom(run, "report-task-finished", "report-task-finished", [
      "main",
    ])
    await room.settleAndMatchPicked(ELAPSED_MS)
  })
})
