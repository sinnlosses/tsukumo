import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = "every"

// 流れ: ターンの流れ（依頼 → ツール → report → report の closing の締めのセリフ）
// 場面: `report-tool-quick`（`turn-finished` が届いたところで画面の構造とメッセージの列を期待値と比べる）
// 残す理由: 流れ（4.1）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("ターンの流れ", () => {
  test("依頼からツール・report・closing の締めのセリフまで流れ、メインビューとキャラビューに出る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "turn-flow",
      scene: "report-tool-quick",
      viewport: "wide",
      domRoots: ["page"],
    })

    await room.waitForEvent("turn-finished")
    await room.settleAndMatchWithMessages(ELAPSED_MS)
  })
})
