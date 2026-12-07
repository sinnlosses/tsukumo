import type { Page } from "playwright-core"

import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = "every"

// 流れ: 会話の画面の読み上げとフォーカス（送って閉じるまでの読み上げ・`main`・スキップリンク・入力欄の名前と輪・
//   狭い画面で Tab の止まり先が重ねた立ち絵の段に隠れない）
// 場面: 名指し無し（開いた直後・送る）と `phone-phases`（390x844 で段より下の最初の止まり先へ Tab で移り、
//   止まった要素の下端が `[data-region="character"]` の上端より上にあることを測る）。
//   期待値は撮らず、`ScenarioRoom.announced` と DOM で判定する
// 残す理由: 流れ（4.7）。実寸（計算された輪・Tab の順と位置）
//
// 読み上げは、読み上げの領域（`[data-live-announcer]`）へ挿入された文の順と回数で見る。

const COMPOSER = 'textarea[aria-label="依頼を書く"]'

/** Tab で止まりうる要素の候補。`tabIndex` が負のものと描かれていないものは呼ぶ側が外す。 */
const TAB_STOP_CANDIDATES =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]"

function count(texts: readonly string[], text: string): number {
  return texts.filter((entry) => entry === text).length
}

/** フォーカスが `selector` に当たる要素に入るまで待つ。 */
async function waitForFocus(page: Page, selector: string): Promise<void> {
  await page.waitForFunction((target) => document.activeElement?.matches(target) === true, selector)
}

test.describe("会話の画面の読み上げとフォーカス", () => {
  test("開いた直後は入力欄にフォーカスがあり、名前と輪があり、main が1つで、スキップリンクが最初の Tab 停止になる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "live-region-focus-opening",
      scene: "none",
      viewport: "wide",
      domRoots: [],
    })
    const { page } = room

    await waitForFocus(page, COMPOSER)
    expect(
      await page.locator(COMPOSER).evaluate((element) => {
        const style = getComputedStyle(element)
        return { style: style.outlineStyle, width: style.outlineWidth }
      }),
    ).toEqual({ style: "solid", width: "1px" })
    expect(await page.getByRole("main", { name: "メインビュー" }).count()).toBe(1)
    expect(await page.getByRole("main").count()).toBe(1)

    const firstStop = await page.evaluate(
      () =>
        document.querySelector(
          "a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex='-1'])",
        )?.textContent,
    )
    expect(firstStop).toBe("入力欄へ移る")
    await page.getByRole("button", { name: "入力欄へ移る" }).focus()
    await page.keyboard.press("Enter")
    await waitForFocus(page, COMPOSER)

    const textArea = room.page.locator("textarea")
    await textArea.fill("読み上げを確かめたい（架空の依頼）")
    await textArea.press("Meta+Enter")
    await room.waitForEvent("turn-finished")

    await expect.poll(async () => count(await room.announced(), "レポートが届いた")).toBe(1)
    expect(count(await room.announced(), "作業を始めた")).toBe(1)
  })

  test("390x844 で重ねた立ち絵の段に隠れた要素へ Tab で移ると、止まった要素が段より上に出る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "live-region-focus-phone-stage",
      scene: "phone-phases",
      viewport: "phone",
      domRoots: [],
    })
    const { page } = room
    const main = page.locator('[data-region="main"]')
    await main.locator("details[data-report-step]").nth(3).waitFor()

    // 本文を頭まで戻し、段より下にある最初の止まり先を的にして、その直前の止まり先へ転がさずにフォーカスを置く。
    const target = await main.evaluateHandle((scroller, candidates) => {
      scroller.scrollTop = 0
      const stageTop =
        document.querySelector('[data-region="character"]')?.getBoundingClientRect().top ??
        Number.POSITIVE_INFINITY
      const stops = [...scroller.querySelectorAll<HTMLElement>(candidates)].filter(
        (element) => element.tabIndex >= 0 && element.checkVisibility(),
      )
      const index = stops.findIndex((stop) => stop.getBoundingClientRect().top >= stageTop)
      stops[index - 1]?.focus({ preventScroll: true })
      return index > 0 ? stops[index] : undefined
    }, TAB_STOP_CANDIDATES)

    await page.keyboard.press("Tab")

    const landed = await target.evaluate((element) => ({
      reachedTarget: element !== undefined && element === document.activeElement,
      bottom: element?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
      stageTop:
        document.querySelector('[data-region="character"]')?.getBoundingClientRect().top ??
        Number.NEGATIVE_INFINITY,
    }))
    expect(landed.reachedTarget).toBe(true)
    expect(landed.bottom).toBeLessThanOrEqual(landed.stageTop)
  })
})
