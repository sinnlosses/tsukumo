import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["other-screens"] as const satisfies readonly E2eRegion[]

// 流れ: 保存された最終レポートの見直し（帯の口からページを開いて1件を読む）
// 場面: `report-task-finished`（架空のタスクを終える `report` が1件保存される）
// 残す理由: 流れ（4.1）。保存から手続き越しの読み出しまでは実サーバでしか通らない

test.describe("最終レポートの見直し", () => {
  test("帯からページを開くと、保存された1件が一覧に出て紙で読める", async ({ run }) => {
    const room = await run.open({
      scenario: "report-archive",
      scene: "report-task-finished",
      viewport: "wide",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")

    // 凍らせた時計のままだと、手続きの応答が画面へ通知されない（通知は timer で束ねられる）。画面を撮らないので進めてよい。
    await room.page.clock.resume()
    await room.page
      .getByRole("navigation", { name: "画面" })
      .getByRole("link", { name: "レポート" })
      .click()

    // 開いている行は ID と結論を外すので、行は「紙に開いている」で当てる。
    await expect(room.page.locator("[data-archive-rows]")).toContainText("紙に開いている")
    await expect(room.page.locator("[data-report-body]:visible")).toContainText("段が1つでも札に")
  })
})
