// やり取りの開閉と古い全文の畳みで、基準の行が画面の上で動かないことを確かめる手順。Chromium と WebKit の E2E が同じ手順を流す。

import type { Locator, Page } from "playwright-core"

import {
  framesOf,
  moveOverPaper,
  scrollUpTo,
  settle,
  startRecording,
  TOLERANCE_PX,
} from "./report-follow-procedure.ts"
import { expect } from "./room-fixture.ts"
import type { ScenarioOptions, ScenarioRoom } from "./scenario-open.ts"

/** 手順が要る部屋の形。依頼7が作業中のまま止まり、本文・完了・依頼8〜10があとから届く。 */
export const TURN_FOLD_ROOM = {
  scene: "turn-fold",
  domRoots: [],
} as const satisfies Omit<ScenarioOptions, "scenario" | "viewport">

export const TURN_FOLD_VIEWPORTS = ["large", "phone"] as const

/** 全部のターンが届いてから読み直す。全文の3件と畳んだカードの7件が並ぶ。 */
export async function reopenAllTurns(room: ScenarioRoom): Promise<Page> {
  const { page } = room
  await room.waitForEvent("turn-finished", 10)
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(page.locator('[data-turn][data-turn-form="full"]')).toHaveCount(3)
  return page
}

/** 下端を見て古いやり取りを開き、本文が続けて届いてから閉じる。押した行は動かない。 */
export async function openAndCloseAtTail(
  room: ScenarioRoom,
  motion: "reduce" | "no-preference",
): Promise<void> {
  const page = await openFolded(room)
  await page.emulateMedia({ reducedMotion: motion })
  await moveOverPaper(page)
  await page.mouse.wheel(0, 10_000)
  await rest(page)
  const tail = (await framesOf(page)).at(-1)
  expect(tail?.top).toBeGreaterThan(0)
  expect((tail?.last ?? NaN) - (tail?.top ?? NaN)).toBeLessThanOrEqual(TOLERANCE_PX)

  const card = cardOf(page, 4)
  await expect(card).toBeInViewport({ ratio: 1 })
  const opened = await topOf(card)
  await card.click()
  await expect(card).toHaveAttribute("aria-expanded", "true")
  await rest(page)
  await expectTop(card, opened)

  const before = (await framesOf(page)).at(-1)
  await room.waitForEvent("report")
  await rest(page)
  expect((await framesOf(page)).at(-1)?.last).toBeGreaterThan((before?.last ?? NaN) + 100)
  await expectTop(card, opened)

  await card.click()
  await expect(card).toHaveAttribute("aria-expanded", "false")
  await rest(page)
  await expectTop(card, opened)
}

/** 開いて下へ送り、線に留まった行から閉じる。 */
export async function closeFromStuckRow(room: ScenarioRoom): Promise<void> {
  const page = await openFolded(room)
  await room.waitForEvent("report")
  await rest(page)
  await moveOverPaper(page)
  const card = cardOf(page, 4)
  const paperTop = await topOf(page.locator('main[data-region="main"]'))
  for (let turned = 0; turned < 40 && (await topOf(card)) < paperTop + 100; turned += 1) {
    await page.mouse.wheel(0, -200)
    await rest(page)
  }
  await card.click()
  await expect(card).toHaveAttribute("aria-expanded", "true")
  await rest(page)
  await page.mouse.wheel(0, (await topOf(card)) - paperTop + 150)
  await rest(page)
  const stuck = await topOf(card)
  expect(stuck - (await topOf(turnOf(page, "架空の依頼4")))).toBeGreaterThan(50)

  await card.click()
  await expect(card).toHaveAttribute("aria-expanded", "false")
  await rest(page)
  await expectTop(card, stuck)
}

/** 古い全文を読んでいる最中に依頼が始まって完了しても全文のまま動かず、画面の外へ出てから畳まれる。 */
export async function foldOnlyAfterLeaving(room: ScenarioRoom): Promise<void> {
  // 記録は字の節を1つずつ見る。本文は語の区切りで節が分かれるので、その段落にしか無い1語を渡す。
  const page = await openFolded(room, "場所")
  await room.waitForEvent("turn-finished", 9)
  await rest(page)
  await moveOverPaper(page)
  await scrollUpTo(page)
  await rest(page)
  const from = (await framesOf(page)).length - 1
  const read = turnOf(page, "架空の読む場所")

  await room.waitForEvent("turn-finished", 10)
  await rest(page)
  await page.clock.runFor(150)
  await rest(page)
  await expect(read).toHaveAttribute("data-turn-form", "full")
  const places = (await framesOf(page)).slice(from).map(({ place }) => place ?? NaN)
  const start = places[0] ?? NaN
  expect(places.filter((place) => !(Math.abs(place - start) <= TOLERANCE_PX))).toEqual([])

  await page.mouse.wheel(0, 10_000)
  await rest(page)
  await expect(read).toHaveAttribute("data-turn-form", "full")
  const visible = page.locator("[data-turn]").getByText("架空の10番目の答え")
  const seen = await topOf(visible)
  await page.clock.runFor(150)
  await expect(page.locator('[data-turn][data-turn-form="full"]')).toHaveCount(3)
  await rest(page)
  await expectTop(visible, seen)
}

/** 上へ送るとやり取り欄の印が読んでいるやり取りへ移り、下端へ戻すと最新へ戻る。 */
export async function markFollowsReading(room: ScenarioRoom): Promise<void> {
  const page = await openFolded(room)
  await room.waitForEvent("turn-finished", 10)
  await rest(page)
  const mark = page.getByRole("navigation", { name: "やり取り" }).locator('[aria-current="true"]')
  await moveOverPaper(page)
  await page.mouse.wheel(0, 10_000)
  await rest(page)
  await expect(mark).toHaveAccessibleName(/架空の依頼10(?!\d)/)

  await page.mouse.wheel(0, -100_000)
  await rest(page)
  await expect(mark).toHaveAccessibleName(/架空の依頼1(?!\d)/)

  await page.mouse.wheel(0, 100_000)
  await rest(page)
  await expect(mark).toHaveAccessibleName(/架空の依頼10(?!\d)/)
}

/** キーだけでカードへ移って開き、送って読んで閉じる。フォーカスは同じボタンに残る。 */
export async function toggleByKeyboard(
  room: ScenarioRoom,
  tabKey: "Tab" | "Alt+Tab",
): Promise<void> {
  const page = await openFolded(room)
  await rest(page)
  const card = cardOf(page, 4)
  for (let pressed = 0; pressed < 200 && !(await isFocused(card)); pressed += 1) {
    await page.keyboard.press(`Shift+${tabKey}`)
  }
  await expect(card).toBeFocused()
  const button = await card.elementHandle()

  await page.keyboard.press("Enter")
  await expect(card).toHaveAttribute("aria-expanded", "true")
  await rest(page)
  const opened = (await framesOf(page)).at(-1)?.top ?? NaN
  await page.keyboard.press("PageDown")
  await rest(page)
  expect((await framesOf(page)).at(-1)?.top).toBeGreaterThan(opened)

  await page.keyboard.press("Enter")
  await expect(card).toHaveAttribute("aria-expanded", "false")
  await rest(page)
  expect(await button?.evaluate((node) => node === document.activeElement)).toBe(true)
}

/**
 * 古いやり取りがカードで並んだ状態で、毎フレームの記録を始める。
 * 開いたあとに届いた分は時計を止めた上では畳まれないので、読み直して最初から畳んだ形にする。
 */
async function openFolded(room: ScenarioRoom, text?: string): Promise<Page> {
  const { page } = room
  await page.reload({ waitUntil: "domcontentloaded" })
  await page.locator("[data-turn]").first().waitFor()
  return startRecording(room, text)
}

/** 直前の操作が画面に出てから落ち着くまで待つ。`settle` だけだと、操作の前の静止したフレームで抜ける。 */
async function rest(page: Page): Promise<void> {
  const from = (await framesOf(page)).length
  await page.waitForFunction(
    (wanted) => Reflect.get(window, "reportFollowFrames").length >= wanted,
    from + 20,
  )
  await settle(page)
}

function cardOf(page: Page, request: number): Locator {
  return page.getByRole("button", { name: `全文: 架空の依頼${String(request)}`, exact: true })
}

function turnOf(page: Page, text: string): Locator {
  return page.locator("[data-turn]").filter({ has: page.getByText(text) })
}

function isFocused(target: Locator): Promise<boolean> {
  return target.evaluate((node) => node === document.activeElement)
}

async function topOf(target: Locator): Promise<number> {
  return (await target.boundingBox())?.y ?? NaN
}

async function expectTop(target: Locator, top: number): Promise<void> {
  expect(Math.abs((await topOf(target)) - top)).toBeLessThanOrEqual(TOLERANCE_PX)
}
