import type { Locator, Page } from "playwright-core"

import { expect, test, VIEWPORTS } from "./room-fixture.ts"
import type { ScenarioRoom } from "./scenario-open.ts"
import { openTaskListRoomWithRunningTask } from "./task-room.ts"

export const WATCHED_REGIONS = "every"

// 流れ: 会話の画面の段（761〜1100px の柱と重ねて開くサイドバー・境目の 1100/1101px・広いビューポートと狭いビューポートでは柱を出さない・
//   760px 以下は頭・本文・顔と吹き出し・入力欄の縦の1列で境目は 760/761px・頭の ≡ から出る引き出し）
// 場面: 名指し無し。cwd の `FAKE_BEADS_ISSUES_PATH` に架空の課題を置いて進行中を1件立てる足場。
//   狭いビューポートで開いてページ全体（`page`）を撮り、同じ部屋で広いビューポートと境目へビューポートを変える。
//   中くらいのビューポートは 1024px で開いて柱を撮り、同じ部屋で境目の 1100px へビューポートを変えて同じ確かめを繰り返す。
//   縦の1列は `phone-layout`（390x844 で頭・本文・吹き出し・入力欄の位置、吹き出しが切れずに全文が出ること、
//   ページが縦にも横にもスクロールしないことを測り、760 と 761 へビューポートを変える）。
//   引き出しは同じ部屋の続き（390x844 で右端 390・幅 330、段の上下の順、3つのタブと歯車の面を切り替えても横にスクロールしないこと、
//   Esc・覆い・やり取りの行で閉じ、Esc では ≡ にフォーカスが戻ること。開いたままビューポートを広げると引き出しが閉じ、広い画面の本文が押せること）。
//   狭い画面の作業中の流れは `phone-phases`（390x844 で依頼が流れの先頭の投稿・中間レポートが本文ごと4件・末尾にいまの行・
//   済んだフェーズの一覧と「いまのフェーズ」の見出しが無いこと・頭の「手順」が板で開き Esc と覆いのクリックで閉じる・横にスクロールしないこと。
//   板を開いたままビューポートを広げると板が閉じ、広い画面の本文が押せること）
// 残す理由: 実寸（メディアクエリ）

const ELAPSED_MS = 60_000

/** `phone-layout` の場面のターンが走っているあいだの経過（ターンは 60 秒で閉じる）。 */
const PHONE_ELAPSED_MS = 5_000

const RESIZE_SETTLE_TIMEOUT_MS = 15_000

/** 撮ったあと（時計を止めたあと）に板が閉じるのを待つとき、1回に進める時計の幅（ms）。 */
const CLOSE_CLOCK_STEP_MS = 100

function railToggle(page: Page): Locator {
  return page.getByRole("button", { name: "サイドバー", exact: true })
}

function sidebar(page: Page): Locator {
  return page.locator('[data-region="sidebar"]')
}

/** 狭い画面の頭の右上の ≡。 */
function menuToggle(page: Page): Locator {
  return page.getByRole("button", { name: "やり取りとタスクを開く", exact: true })
}

type Box = { readonly top: number; readonly bottom: number }

async function box(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { top: rect.top, bottom: rect.bottom }
  })
}

async function rightEdge(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().right)
}

async function leftEdge(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().left)
}

/** ページの横の幅（ビューポートより広ければ横にスクロールする）。 */
async function scrollWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth)
}

/**
 * 下から上がる板を閉じ、背後が押せる（`:modal` が消える）まで待つ。
 * 板は閉じ待ちを動きの終わりかタイマーで受けるが、E2E は時計を止めていて動きを減らす設定でもあるので、閉じる間だけ動きを戻す。
 */
async function closeWhileMotionPlays(page: Page, close: () => Promise<void>): Promise<void> {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await close()
  await page.waitForFunction(() => document.querySelector("dialog:modal") === null)
  await page.emulateMedia({ reducedMotion: "reduce" })
}

/** `match` は部屋につき1回だけ真にする（`settleAndMatch` は時計を止める）。 */
async function expectRailOverlay(room: ScenarioRoom, match: boolean): Promise<void> {
  const { page } = room
  const toggle = railToggle(page)

  expect(await sidebar(page).isVisible()).toBe(false)
  expect(await toggle.getAttribute("aria-expanded")).toBe("false")
  await toggle.getByText("1", { exact: true }).waitFor()
  const runSettings = page.getByRole("group", { name: "実行の設定" })
  const visibleRunSettings = await runSettings.evaluateAll(
    (elements) => elements.filter((element) => element.checkVisibility()).length,
  )
  expect(visibleRunSettings).toBe(1)
  expect(await sidebar(page).getByRole("group", { name: "実行の設定" }).isVisible()).toBe(false)

  await toggle.click()
  expect(await toggle.getAttribute("aria-expanded")).toBe("true")
  await sidebar(page).waitFor()
  expect(await rightEdge(sidebar(page))).toBeLessThan(await leftEdge(toggle))
  if (match) {
    await room.settleAndMatchPicked(ELAPSED_MS)
  }

  await page.keyboard.press("Escape")
  await sidebar(page).waitFor({ state: "hidden" })
  expect(await toggle.evaluate((element) => element === document.activeElement)).toBe(true)

  await toggle.click()
  await sidebar(page).waitFor()
  await page.locator('[data-region="main"]').click({ position: { x: 20, y: 20 } })
  await sidebar(page).waitFor({ state: "hidden" })
  expect(await toggle.getAttribute("aria-expanded")).toBe("false")
}

test.describe("会話の画面の段", () => {
  test("中くらいのビューポート幅（1024px と境目の 1100px）ではサイドバーが柱に畳まれ、柱のボタンで重ねて開き、Esc と外側で閉じる", async ({
    run,
  }) => {
    const room = await openTaskListRoomWithRunningTask(
      run,
      "conversation-tier-medium",
      ["sidebar"],
      "medium",
    )
    await expectRailOverlay(room, true)
    await room.resize(VIEWPORTS["tier-edge-medium"])
    await expectRailOverlay(room, false)
  })

  test("狭いビューポート幅では柱もタブ帯もサイドバーも出さずに頭の「≡」を出し、広いビューポート幅（1440px と境目の 1101px）では柱を出さずサイドバーと左右の仕切りが並ぶ", async ({
    run,
  }) => {
    const room = await openTaskListRoomWithRunningTask(
      run,
      "conversation-tier-narrow",
      ["page"],
      "narrow",
    )
    const { page } = room

    await menuToggle(page).waitFor()
    expect(await railToggle(page).isVisible()).toBe(false)
    expect(await page.getByRole("tablist").count()).toBe(0)
    expect(await sidebar(page).isVisible()).toBe(false)
    await room.settleAndMatch(ELAPSED_MS)

    for (const viewport of [VIEWPORTS.large, VIEWPORTS["tier-edge-large"]]) {
      await room.resize(viewport)
      await sidebar(page).waitFor()
      expect(await railToggle(page).isVisible()).toBe(false)
      expect(
        await page.getByRole("separator", { name: "メインビューとサイドバーの境界" }).isVisible(),
      ).toBe(true)
    }
  })

  test("390x844 では上から頭・本文・入力欄の縦の1列で、顔と吹き出しは本文の下端に重なり、スクロールするのは本文だけ。吹き出しは切れずに全文が出て、境目の 760px は頭のまま、761px は柱の段に戻る。≡ の引き出しも開閉でき、キーボードで開いても Esc 1回で閉じて ≡ へ戻り、開いたままビューポートを広げても本文が押せる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "conversation-tier-phone",
      scene: "phone-layout",
      viewport: "phone",
      domRoots: ["screen-nav", "character"],
    })
    const { page } = room
    const head = page.locator('nav[aria-label="画面"]')
    const main = page.locator('[data-region="main"]')
    const character = page.locator('[data-region="character"]')
    const dispatch = page.locator('[data-region="dispatch"]')
    const balloon = character.getByRole("button", { name: /^その前に/u })

    await balloon.waitFor()
    await head.getByRole("button", { name: /^手順/u }).waitFor()
    expect(await menuToggle(page).isVisible()).toBe(true)

    const [headBox, mainBox, characterBox, dispatchBox] = await Promise.all(
      [head, main, character, dispatch].map(box),
    )
    expect(headBox?.top).toBe(0)
    expect(mainBox?.top).toBeGreaterThanOrEqual(headBox?.bottom ?? Number.POSITIVE_INFINITY)
    expect(characterBox?.top).toBeGreaterThan(mainBox?.top ?? Number.POSITIVE_INFINITY)
    expect(characterBox?.bottom).toBe(mainBox?.bottom)
    expect(dispatchBox?.top).toBeGreaterThanOrEqual(mainBox?.bottom ?? Number.POSITIVE_INFINITY)
    expect(dispatchBox?.bottom).toBe(844)
    expect((await box(balloon)).bottom).toBeLessThanOrEqual(dispatchBox?.top ?? 0)

    const clipped = await balloon.evaluate((element) => element.scrollHeight > element.clientHeight)
    expect(clipped).toBe(false)
    await expect(balloon).toContainText(/念のため確かめてから進めたいのだ。$/u)
    const scroll = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }))
    expect(scroll.width).toBeLessThanOrEqual(390)
    expect(scroll.height).toBeLessThanOrEqual(844)

    expect(await page.getByRole("tablist").count()).toBe(0)
    expect(await sidebar(page).isVisible()).toBe(false)
    expect(await page.locator('nav[aria-label="やり取り"]').isVisible()).toBe(false)
    expect(
      await character.locator("[data-character-stage] [data-expression]").first().isVisible(),
    ).toBe(false)
    await room.settleAndMatchPicked(PHONE_ELAPSED_MS)

    await expectDrawerFlow(room)

    await room.resize(VIEWPORTS["tier-edge-narrow"])
    expect(await menuToggle(page).isVisible()).toBe(true)
    expect(await railToggle(page).isVisible()).toBe(false)

    await room.resize(VIEWPORTS["tier-edge-rail"])
    await railToggle(page).waitFor()
    await menuToggle(page).waitFor({ state: "detached" })

    await room.resize(VIEWPORTS.phone)
    await expectDrawerSurvivesWiden(room)
  })

  test("700x450 の背の低い画面でカードが無いときは、立ち絵の段が顔の輪と2行の吹き出しに縮んで本文が 154px 以上読め、吹き出しを押すと全文が出てもう一度で2行に戻る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "conversation-tier-phone-short",
      scene: "phone-layout",
      viewport: "narrow-short",
      domRoots: [],
    })
    const { page } = room
    const character = page.locator('[data-region="character"]')
    const balloon = character.getByRole("button", { name: /^その前に/u })
    const face = character.locator("[data-phone-face]")

    await balloon.waitFor()
    await expect(face).toBeVisible()
    await expect(character.locator("[data-phone-figure]")).toBeHidden()

    const readable =
      (await box(character)).top - (await box(page.locator('[data-region="main"]'))).top
    expect(readable).toBeGreaterThanOrEqual(154)

    const text = balloon.locator("span").first()
    const clamped = (): Promise<string> =>
      text.evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-line-clamp"))
    expect(await clamped()).toBe("2")

    await balloon.click()
    await expect(balloon).toHaveAttribute("data-phone-open", "")
    expect(await clamped()).toBe("none")

    await balloon.click()
    await expect(balloon).not.toHaveAttribute("data-phone-open")
    expect(await clamped()).toBe("2")
  })

  async function expectDrawerFlow(room: ScenarioRoom): Promise<void> {
    const { page } = room
    const toggle = menuToggle(page)
    const drawer = page.getByRole("dialog", { name: "引き出し" })

    await toggle.click()
    await drawer.waitFor()

    const drawerBox = await drawer.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return { right: rect.right, width: rect.width }
    })
    expect(drawerBox).toEqual({ right: 390, width: 330 })
    const tops = await Promise.all(
      [
        drawer.getByRole("tablist"),
        drawer.getByRole("tabpanel"),
        drawer.getByRole("button", { name: "＋ 新しいやり取り" }),
      ].map(async (locator) => (await box(locator)).top),
    )
    expect(tops).toEqual(tops.toSorted((a, b) => a - b))
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390)

    for (const tab of ["タスク", "使用量", "やり取り"]) {
      await drawer.getByRole("tab", { name: tab }).click()
      expect(await drawer.getByRole("tab", { name: tab }).getAttribute("aria-selected")).toBe(
        "true",
      )
      const tabId = await drawer.getByRole("tab", { name: tab }).getAttribute("id")
      const panelId = await drawer.getByRole("tab", { name: tab }).getAttribute("aria-controls")
      expect(await drawer.getByRole("tabpanel").getAttribute("id")).toBe(panelId)
      expect(await drawer.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(tabId)
      expect(await scrollWidth(page)).toBeLessThanOrEqual(390)
    }
    await page.keyboard.press("Escape")
    await drawer.waitFor({ state: "hidden" })
    expect(await toggle.evaluate((element) => element === document.activeElement)).toBe(true)

    await toggle.click()
    await drawer.waitFor()
    await page.mouse.click(20, 422)
    await drawer.waitFor({ state: "hidden" })
    expect(await toggle.getAttribute("aria-expanded")).toBe("false")

    await toggle.click()
    await drawer.getByRole("button", { name: /架空のタスクを進めて/u }).click()
    await drawer.waitFor({ state: "hidden" })
    expect(await page.locator('[data-region="main"]').isVisible()).toBe(true)

    await toggle.focus()
    await page.keyboard.press("Enter")
    await drawer.waitFor()
    await page.keyboard.press("Escape")
    await expect(drawer).toBeHidden()
    await expect(toggle).toBeFocused()
  }

  test("390x844 の作業中は依頼が流れの先頭の投稿・中間レポートが本文ごと流れに積まれ・末尾にいまの行が出て、済んだフェーズの一覧といまのフェーズの見出しが無く、頭の「手順」が板で開き Esc と覆いで閉じる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "conversation-tier-phone-sheet",
      scene: "phone-phases",
      viewport: "phone",
      domRoots: ["main"],
    })
    const { page } = room
    const main = page.locator('[data-region="main"]')
    const interimReports = main.locator("details[data-report-step]")
    const stepsButton = page
      .locator('nav[aria-label="画面"]')
      .getByRole("button", { name: /^手順/u })
    const stepsSheet = page.getByRole("dialog", { name: "依頼の手順" })

    await interimReports.nth(3).waitFor()
    expect(await interimReports.count()).toBe(4)
    expect(
      await main.getByRole("region", { name: /^(済んだフェーズ|いまのフェーズ)/u }).count(),
    ).toBe(0)
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390)

    await stepsButton.click()
    await stepsSheet.waitFor()
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390)
    await closeWhileMotionPlays(page, () => page.keyboard.press("Escape"))

    await stepsButton.click()
    await stepsSheet.waitFor()
    await closeWhileMotionPlays(page, () => page.mouse.click(195, 40))
    await room.settleAndMatchPicked(PHONE_ELAPSED_MS)

    await stepsButton.click()
    await stepsSheet.waitFor()
    expect(await page.evaluate(() => document.querySelector("dialog:modal") !== null)).toBe(true)

    // 板は広げると閉じる。撮ったあとは時計が止まっていて閉じる動きのタイマーが鳴らないので、進めながら待つ。
    await room.resize(VIEWPORTS.large)
    await sidebar(page).waitFor()
    await expect
      .poll(async () => {
        await page.clock.runFor(CLOSE_CLOCK_STEP_MS)
        return page.evaluate(() => document.querySelector("dialog:modal") === null)
      })
      .toBe(true)
    await page
      .getByRole("button", { name: "手順", exact: false })
      .first()
      .click({ timeout: RESIZE_SETTLE_TIMEOUT_MS })
  })

  async function expectDrawerSurvivesWiden(room: ScenarioRoom): Promise<void> {
    const { page } = room

    await menuToggle(page).click()
    await page.getByRole("dialog", { name: "引き出し" }).waitFor()
    expect(await page.evaluate(() => document.querySelector("dialog:modal") !== null)).toBe(true)

    await room.resize(VIEWPORTS.large)
    await sidebar(page).waitFor()
    await page.waitForFunction(() => document.querySelector("dialog:modal") === null, undefined, {
      timeout: RESIZE_SETTLE_TIMEOUT_MS,
    })
    await page
      .getByRole("button", { name: "手順", exact: false })
      .first()
      .click({ timeout: RESIZE_SETTLE_TIMEOUT_MS })
  }
})
