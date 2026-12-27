import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 委譲中の補足メッセージ（バックグラウンドタスクが残っているあいだに送ってもカードが増えず、プログレスバーが親のワークプランのまま残り、
//   流れに言葉〔右寄せの投稿〕が出て、答え〔直近のセリフ〕が入力欄の上の声の帯に出る）
// 場面: `aside-delegating`（フェーズ2でバックグラウンドの委譲を1件残したままターンを閉じる。
//   `turn-finished` のあと入力欄から ⌘⏎ で送ると、サーバが脇の話と決めて `aside` が戻り、次の場面 `aside-answer` のセリフが答えになる）。
//   判定は DOM の構造とメッセージの列
// 残す理由: 流れ（4.1）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

/** 補足メッセージのターンの `turn-finished` が何回目か（委譲したターン + 補足メッセージのターン）。 */
const ASIDE_TURN_FINISHED_OCCURRENCE = 2

test.describe("委譲中の補足メッセージ", () => {
  test("バックグラウンドタスクが残っているあいだに送っても札は増えず、帯は親のワークプランのまま、流れに言葉、声の帯に答えが出る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "aside-thread",
      scene: "aside-delegating",
      viewport: "wide",
      domRoots: ["main"],
    })
    const main = room.page.locator('[data-region="main"]')
    // ターンの終わりのあとに駆動が流す `setting-confirmed` まで待つ（送る要求と届く順を競わせない）。
    await room.waitForEvent("turn-finished")
    await room.waitForEvent("setting-confirmed")

    const textArea = room.page.locator("textarea")
    await textArea.fill("いまどこ？（架空の補足メッセージ）")
    await textArea.press("Meta+Enter")

    await room.waitForEvent("aside")
    await room.waitForEvent("turn-finished", ASIDE_TURN_FINISHED_OCCURRENCE)
    await main.locator('[data-speaker="user"]', { hasText: "いまどこ？" }).waitFor()

    await expect(main.locator('section[aria-label="進み具合"]')).toContainText("委譲先に任せる", {
      useInnerText: true,
    })
    await expect(main.locator("[data-work-strip] [data-work-strip-now]")).toContainText(
      "架空の委譲",
      { useInnerText: true },
    )
    await expect(
      room.page.locator('[data-speaker="character"]', {
        hasText: "いまは委譲先が段2を進めている",
      }),
    ).toContainText("いまは委譲先が段2を進めているところ。", { useInnerText: true })
    await expect(room.page.locator('[data-region="character"] [data-outline-turn]')).toHaveCount(1)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })
})
