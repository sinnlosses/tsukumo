import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 入力欄から送る（⌘Enter で送ると `prompt` が流れ、`request` が戻る・打っている最中の Esc でフォーカスがメインビューの根へ移る）
// 場面: 名指し無し（`opening` → 送ると疑似セッションの `turns` の先頭の `report`）。判定は DOM の構造とメッセージの列
// 残す理由: 流れ（4.1）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("入力欄から送る", () => {
  test("入力欄に書いて ⌘Enter で送ると prompt が流れ、request が戻って続きの場面が流れる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "input-dispatch",
      scene: "none",
      viewport: "wide",
      domRoots: ["main", "dispatch"],
    })

    const textArea = room.page.locator("textarea")
    await textArea.fill("入力欄から送る場面を見たい（架空の依頼）")
    await textArea.press("Meta+Enter")

    await room.waitForEvent("request")
    await room.waitForEvent("turn-finished")
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })

  test("入力欄に打っている最中に Esc を押すと、フォーカスがメインビューの根へ移る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "input-dispatch",
      scene: "none",
      viewport: "wide",
      domRoots: [],
    })

    const textArea = room.page.locator("textarea")
    await textArea.fill("Esc でメインビューへ移る場面を見たい（架空の依頼）")
    await textArea.focus()
    await room.page.keyboard.press("Escape")

    await expect(room.page.locator("[data-main-view]")).toBeFocused()
  })
})
