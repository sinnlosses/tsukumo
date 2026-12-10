import type { Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["screen-nav", "character"] as const satisfies readonly E2eRegion[]

// 流れ: 歯車の設定の「演出」の面の「動き」（「減らす」にすると OS の設定が無くても立ち絵などの無限のアニメーションが1周で止まり、
//   「OS の設定に従う」で戻る）
// 場面: `work-strip-background`（OS の動きを減らす設定は場面の既定で立っているので外して測る。
//   期待値は撮らず、無限のアニメーションの数で判定する）
// 残す理由: 流れ。実ブラウザの CSS でしか確かめられない
//
// 設定の保存先は docs/architecture/screen-design/setting-place.md「設定の配置先」。

/** 無限に繰り返すアニメーションを持つ要素（と ::before・::after）の数。 */
function countInfiniteAnimations(page: Page): Promise<number> {
  return page.evaluate(() => {
    const isInfinite = (style: CSSStyleDeclaration): boolean =>
      style.animationIterationCount.split(",").some((value) => value.trim() === "infinite")
    return [...document.querySelectorAll("*")]
      .flatMap((element) => [
        getComputedStyle(element),
        getComputedStyle(element, "::before"),
        getComputedStyle(element, "::after"),
      ])
      .filter(isInfinite).length
  })
}

test.describe("動きを減らす", () => {
  test("「減らす」で無限の動きが止まり、「OS の設定に従う」で戻る", async ({ run }) => {
    const room = await run.open({
      scenario: "motion-preference",
      scene: "work-strip-background",
      viewport: "large",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    const { page } = room
    // 場面は既定で OS の「動きを減らす」を立てているので、OS 側は外して歯車の好みだけを動かす。
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await expect.poll(() => countInfiniteAnimations(page)).toBeGreaterThan(0)

    await page.locator('button[aria-label="設定"][aria-haspopup="dialog"]').click()
    const dialog = page.getByRole("dialog", { name: "設定" })
    await dialog.getByRole("button", { name: "演出" }).click()
    const motion = dialog.getByRole("radiogroup", { name: "動きを減らすか" })
    await motion.getByRole("radio", { name: "減らす", exact: true }).click()
    await expect.poll(() => countInfiniteAnimations(page)).toBe(0)

    await motion.getByRole("radio", { name: "OS の設定に従う", exact: true }).click()
    await expect.poll(() => countInfiniteAnimations(page)).toBeGreaterThan(0)
  })
})
