import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 無人のループの会話の更新（1件を終えたターンのあと、サーバが会話を消し、更新した会話に同じ依頼文が1回だけ届いて次のターンが進む）
// 場面: `loop-renewal`（自分の依頼文で起こす予約を置き、`finished` の `report` でターンを閉じる）。
//   サーバが送る `/clear` で次の場面 `loop-renewal-clear` が会話を消し、送り直した依頼で `loop-renewal-next` が短く答える。
//   判定は DOM の構造とメッセージの列
// 残す理由: 流れ・往復

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

/** 送り直した依頼のターンの `turn-finished` が何回目か（1件を終えたターン + `/clear` のターン + 送り直した依頼のターン）。 */
const RESENT_TURN_FINISHED_OCCURRENCE = 3

test.describe("会話の更新", () => {
  test("1件を終えると会話が消え、同じ依頼文が1回だけ届いて、更新した会話の先頭の依頼になる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "loop-renewal",
      scene: "loop-renewal",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    await room.waitForEvent("turn-finished", RESENT_TURN_FINISHED_OCCURRENCE)

    await expect(room.page.locator('[data-region="main"] [data-speaker="user"]')).toHaveCount(1)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })
})
