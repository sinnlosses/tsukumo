import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 会話の更新のあとの最初のやり取りのカードの末尾に終えた会話の一覧が出て、お願いのある行を押すと切り替え画面がその会話を選んだ状態で開く（切り替えはしない）
// 場面: `renewed-list`（一覧を流してから `conversation-renewed`・依頼・応答。お願いのある行が2件、無い会話が1件）。判定は DOM の構造
// 残す理由: 流れ

const ELAPSED_MS = 60_000

/** 場面 `renewed-list` の3行目（お願いのある2件目）のセッションのID。 */
const CHOSEN_SESSION_ID = "2d000000-0000-4000-8000-000000000003"

test.describe("会話の更新の一覧", () => {
  test("お願いのある行を押すと、切り替え画面がその会話を選んだ状態で開き、会話は切り替わらない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "renewed-list",
      scene: "renewed-list",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    const row = room.page.getByRole("button", { name: /知らせの文言を言い換える/u })
    await row.click()

    const selected = room.page
      .getByRole("listbox", { name: "セッション" })
      .getByRole("option", { selected: true })
    await expect(selected).toHaveCount(1)
    await expect(selected).toHaveAttribute("id", new RegExp(CHOSEN_SESSION_ID, "u"))
    await room.settleAndMatchPicked(ELAPSED_MS)
  })
})
