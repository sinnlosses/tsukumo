import type { Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "other-screens"] as const satisfies readonly E2eRegion[]

// 流れ: トークンの画面の見直し（ターンが進行中でも始められ、結果のカードが出て、仕事の画面のメインビューは変わらない）
// 場面: `work-strip-plan-pending`（ターンが進行中のまま止まる）と疑似セッションの `usageReview.review`。
//   仕事の画面とトークンの画面を同じ tsukumo の2つのタブで開く。期待値は撮らず DOM で判定する
// 残す理由: 流れ（4.12）。往復（仕事の会話とは別の問い合わせ）

const MAIN_VIEW = '[data-region="main"]'

/** メインビューの中身（要素の数と文字）。ブラウザの時計は凍っているので、経過の表示も動かない。 */
function mainViewContent(
  page: Page,
): Promise<{ readonly elements: number; readonly text: string }> {
  return page.locator(MAIN_VIEW).evaluate((element) => ({
    elements: element.querySelectorAll("*").length,
    text: element instanceof HTMLElement ? element.innerText : "",
  }))
}

test.describe("トークンの画面の見直し", () => {
  test("ターンが進行中でも始められ、結果のカードが出て、仕事の画面のメインビューは変わらない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "usage-review-own-session",
      scene: "work-strip-plan-pending",
      viewport: "wide",
      domRoots: [],
    })
    const work = room.page
    await room.waitForEvent("tool-started")
    // 取得中の表示が済んでから基準を読む（済む前に読むと、あとで中身が変わって食い違う）。
    await expect(work.locator(`${MAIN_VIEW} [aria-busy="true"]`)).toHaveCount(0)
    const before = await mainViewContent(work)

    const tokens = await work.context().newPage()
    const tokensUrl = new URL(work.url())
    tokensUrl.hash = "#token-usage"
    await tokens.goto(tokensUrl.toString())
    const start = tokens.getByRole("button", { name: "減らし方を見てもらう" })
    await start.waitFor()
    expect(await start.isDisabled()).toBe(false)
    await start.click()

    await room.waitForEvent("usage-review-ended")
    const section = tokens.getByRole("region", { name: "減らし方を見てもらう" })
    await section.getByText("架空のツールの結果が大きい").waitFor()
    expect(await section.getByRole("article").count()).toBe(3)

    await expect.poll(() => mainViewContent(work)).toEqual(before)
    await tokens.close()
  })
})
