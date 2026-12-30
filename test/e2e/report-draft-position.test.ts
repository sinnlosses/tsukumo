import type { Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 草稿から確定版への切り替えで紙の上端と結論の欄の上端が動かない
// 場面: `report-draft-held`・`report-draft-held-wrap`（作業の名前が折り返す）
// 残す理由: 実寸（位置は実ブラウザでしか測れない。期待値は撮らず、2時点の上端の差を1px以下で見る）
//
// 草稿のあいだだけ本文を下端へ寄せると、確定で紙が頭へ跳ねて見える。

/** 副画素の丸め（1px まで）。 */
const TOLERANCE_PX = 1

const DRAFT = '[aria-label="書きかけのレポート"]'
const PAPER = 'section[class*="main-step"]'
/** 結論の欄。紙の上端が同じでも、頭の行の高さが違うとここがずれる。 */
const HEAD = '[data-report-region="head"]'

async function topOf(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluate((element) => element.getBoundingClientRect().top)
}

async function draftTops(page: Page): Promise<{ paper: number; head: number }> {
  await page.locator(`${DRAFT} ${HEAD}`).waitFor()
  return { paper: await topOf(page, DRAFT), head: await topOf(page, `${DRAFT} ${HEAD}`) }
}

async function finalTops(page: Page): Promise<{ paper: number; head: number }> {
  await page.locator(DRAFT).waitFor({ state: "detached" })
  await expect(page.locator(PAPER)).toBeVisible()
  return { paper: await topOf(page, PAPER), head: await topOf(page, `${PAPER} ${HEAD}`) }
}

test.describe("草稿から確定版への切り替え", () => {
  for (const scene of ["report-draft-held", "report-draft-held-wrap"] as const) {
    for (const viewport of ["wide", "narrow", "phone"] as const) {
      test(`${viewport} の画面の ${scene} で、紙の上端と結論の欄の上端が草稿と確定版で動かない`, async ({
        run,
      }) => {
        const room = await run.open({
          scenario: "report-draft-position",
          scene,
          viewport,
          domRoots: [],
        })
        await room.waitForEvent("tool-finished")
        const drafted = await draftTops(room.page)
        await room.waitForEvent("turn-finished")
        const finished = await finalTops(room.page)
        expect(Math.abs(finished.paper - drafted.paper)).toBeLessThanOrEqual(TOLERANCE_PX)
        expect(Math.abs(finished.head - drafted.head)).toBeLessThanOrEqual(TOLERANCE_PX)
      })
    }
  }
})
