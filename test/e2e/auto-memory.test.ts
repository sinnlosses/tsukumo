import type { Locator } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"
import { advanceClockUntilVisible } from "./scenario-wait.ts"

export const WATCHED_REGIONS = ["sidebar", "task-board"] as const satisfies readonly E2eRegion[]

// 流れ: 記憶のタブ（開く → 行を押す → サイドシートの本文 → 「一覧を見る」で一覧モード → 別の行 → Esc で閉じる）
// 場面: 名指し無し（`none`）。記憶は fake driver が指す架空の記憶のディレクトリ（`fixture/fake-auto-memory/`）。期待値は撮らず、選んだ行と本文の字で判定する
// 残す理由: 流れ（4.7）

test.describe("記憶のタブ", () => {
  test("行を押すと記憶の面に本文が出て、「一覧を見る」は索引の先頭を選んだ一覧モードを開き、別の行を押すと選びと本文が替わる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "auto-memory",
      scene: "none",
      viewport: "wide",
      domRoots: ["sidebar"],
    })
    const page = room.page

    await expect(page.getByRole("tab", { name: "記憶", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    )

    const overview = page.getByRole("region", { name: "記憶", exact: true })
    const replyRow = overview.getByRole("button", { name: "返事は短めに" })
    // 時計を止めているので、手続きの結果を React へ渡す setTimeout が進まない。行が出るまで進める。
    await advanceClockUntilVisible(page, replyRow)
    await replyRow.click()

    const sheet = page.getByRole("complementary", { name: "返事は短めに" })
    await expect(bodyOf(sheet, "返事は短めに")).toContainText("結論を先に読みたい")

    await overview.getByRole("button", { name: "一覧を見る" }).click()
    const board = page.getByRole("dialog", { name: "記憶", exact: true })
    const replyOption = board.getByRole("option", { name: "返事は短めに" })
    await expect(replyOption).toHaveAttribute("aria-selected", "true")
    await expect(bodyOf(board, "返事は短めに")).toContainText("結論を先に読みたい")

    const checkOption = board.getByRole("option", { name: "完了の前に検査を打つ" })
    await checkOption.click()
    await expect(checkOption).toHaveAttribute("aria-selected", "true")
    await expect(replyOption).toHaveAttribute("aria-selected", "false")
    await expect(bodyOf(board, "完了の前に検査を打つ")).toContainText("検査を打たずに")

    await page.keyboard.press("Escape")
    await expect(board).toBeHidden()
  })
})

function bodyOf(scope: Locator, title: string): Locator {
  return scope
    .getByRole("region", { name: `${title} の本文` })
    .getByRole("article", { name: "本文" })
}
