import type { Page } from "playwright-core"

import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = "every"

// 流れ: 会話の画面の局面（依頼の前・送ったあと・閉じたあとのメインビューの中身〔`data-main-view-content`〕の入れ替えの順・4領域の寸法）
// 場面: 名指し無し（`opening` → 送ると `report`。1440x900 と 1024x768 で寸法を測り、dom の写しは 1440x900 だけ）
// 残す理由: 実寸

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

const CONTENT_LOG = "__mainViewContentLog"

type RegionRect = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

test.describe("会話の画面の局面", () => {
  for (const viewport of ["large", "medium"] as const) {
    test(`送ると働くあいだの中身、閉じるとレポートへこの順に入れ替わり、4領域の位置と大きさは動かない（${viewport}）`, async ({
      run,
    }) => {
      const room = await run.open({
        scenario: `conversation-moment-${viewport}`,
        scene: "none",
        viewport,
        domRoots: viewport === "large" ? ["main"] : [],
      })
      await recordContentChanges(room.page)
      await waitForContent(room.page, "welcome")
      const before = await regionRects(room.page)

      const textArea = room.page.locator("textarea")
      await textArea.fill("局面の入れ替えを見たい（架空の依頼）")
      await textArea.press("Meta+Enter")
      await room.waitForEvent("request")
      await waitForContent(room.page, "work")
      const working = await regionRects(room.page)

      await room.waitForEvent("turn-finished")
      await waitForContent(room.page, "report")
      const delivered = await settledRegionRects(room.page)

      expect(await contentLog(room.page)).toEqual(["welcome", "work", "report"])
      expect(working).toEqual(before)
      expect(delivered).toEqual(before)
      if (viewport === "large") {
        await room.settleAndMatchPicked(ELAPSED_MS)
      }
    })
  }
})

/** メインビューの中身の値が変わるたびに、ページの中の記録に登録する。 */
async function recordContentChanges(page: Page): Promise<void> {
  await page.evaluate((logName) => {
    const log: string[] = []
    Reflect.set(window, logName, log)
    const record = (): void => {
      const value = document
        .querySelector("[data-main-view-content]")
        ?.getAttribute("data-main-view-content")
      if (value !== undefined && value !== null && log.at(-1) !== value) {
        log.push(value)
      }
    }
    record()
    new MutationObserver(record).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-main-view-content"],
    })
  }, CONTENT_LOG)
}

async function contentLog(page: Page): Promise<unknown> {
  return page.evaluate((logName) => Reflect.get(window, logName), CONTENT_LOG)
}

async function waitForContent(page: Page, kind: string): Promise<void> {
  await page.waitForSelector(`[data-main-view-content="${kind}"]`)
}

/**
 * 4領域の寸法が2回続けて一致するまで待った値。
 * 動きを減らす設定（`reduced-motion.css`）は全要素の transition-duration を 1ms にするので、
 * レポートへ替わった直後の1〜2枚は、帯の min-block-size が保った高さから戻る途中の値を返し、メインビューが縮んで見える。
 * 帯の保った高さの変数は同じ描画で外れている。
 */
async function settledRegionRects(page: Page): Promise<Readonly<Record<string, RegionRect>>> {
  let previous = JSON.stringify(await regionRects(page))
  await expect
    .poll(async () => {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      )
      const current = JSON.stringify(await regionRects(page))
      const same = current === previous
      previous = current
      return same
    })
    .toBe(true)
  return regionRects(page)
}

/** 4領域の位置と大きさ。 */
async function regionRects(page: Page): Promise<Readonly<Record<string, RegionRect>>> {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("[data-region]")].map((element) => {
        const rect = element.getBoundingClientRect()
        return [
          element.getAttribute("data-region") ?? "",
          { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        ]
      }),
    ),
  )
}
