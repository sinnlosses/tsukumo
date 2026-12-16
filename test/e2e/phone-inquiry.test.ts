import type { Locator, Page } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test, VIEWPORTS } from "./room-fixture.ts"
import { nextAnimationFrame } from "./scenario-wait.ts"

export const WATCHED_REGIONS = [
  "main",
  "dispatch",
  "character",
] as const satisfies readonly E2eRegion[]

// 流れ: 狭い画面の答え待ちのカード（390x844 で本文をスクロールしてもカードが入力欄のすぐ上から動かずページがスクロールしない・
//   背の低い画面と 320x256 でもカードの中の問いと答えが押せる・「詳しく」の板に1列の形が出て板の中も横にスクロールしない・
//   答えたカードの「答え直す」が押せる高さで見える）
// 場面: `phone-inquiry-pick`・`question-multi`（複数選択）。期待値は撮らない
// 残す理由: 実寸（位置・スクロール）。押した瞬間に答えることは `PendingAskCard` の単体が持つ

function cardOf(page: Page) {
  return page.getByRole("region", { name: "答え待ち" })
}

async function measure(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, bottom, height } = element.getBoundingClientRect()
    return {
      top,
      bottom,
      height,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }
  })
}

/** `target` がカードの矩形の中に収まり、中心を押すと `target` に届くか。 */
async function reachableIn(target: Locator, card: Locator): Promise<boolean> {
  const cardBox = await card.boundingBox()
  if (cardBox === null) {
    return false
  }
  return target.evaluate((element, box) => {
    const rect = element.getBoundingClientRect()
    const found = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return (
      rect.top >= box.y &&
      rect.bottom <= box.y + box.height &&
      found !== null &&
      element.contains(found)
    )
  }, cardBox)
}

test.describe("狭い画面の答え待ちのカード", () => {
  test("390x844 で、本文をスクロールしてもカードは入力欄のすぐ上から動かず、ページは横にも縦にもスクロールしない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-fixed",
      scene: "phone-inquiry-pick",
      viewport: "phone",
      domRoots: [],
    })
    const { page } = room
    const card = cardOf(page)
    await card.waitFor()

    const dispatch = page.locator('[data-region="dispatch"]')
    const gap = async (): Promise<number> => {
      const [cardBox, dispatchBox] = await Promise.all([card.boundingBox(), dispatch.boundingBox()])
      expect(cardBox).not.toBeNull()
      expect(dispatchBox).not.toBeNull()
      return (dispatchBox?.y ?? 0) - ((cardBox?.y ?? 0) + (cardBox?.height ?? 0))
    }
    // 本文の読み込み待ちが残るあいだは高さが変わりうるので、済んでから基準の位置を読む。
    await expect(page.locator('[data-region="main"] [aria-busy="true"]')).toHaveCount(0)
    const before = await card.boundingBox()
    // 本文を転がるほど長くして、いちばん下まで転がす。
    const scrolled = await page.evaluate(() => {
      const main = document.querySelector('[data-region="main"]')
      if (!(main instanceof HTMLElement)) {
        return -1
      }
      const spacer = document.createElement("div")
      spacer.style.height = "3000px"
      main.appendChild(spacer)
      main.scrollTop = 1000
      return main.scrollTop
    })
    expect(scrolled).toBeGreaterThan(0)

    await expect.poll(async () => (await card.boundingBox())?.y).toBe(before?.y)
    expect(await gap()).toBeLessThanOrEqual(1)
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }))
    expect(overflow).toEqual({ x: 0, y: 0 })
    expect(
      await page.getByPlaceholder("答えを書くか、上で選ぶ").count(),
      "質問のあいだの置き文字",
    ).toBe(1)
    expect(await page.getByRole("button", { name: "選択肢へ" }).count()).toBe(0)
  })

  test("360x740 の背の低い画面でも、カードは立ち絵の段と入力欄のあいだに収まり、本文は 28px 残り、ページは横にも縦にもスクロールしない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-short",
      scene: "phone-inquiry-pick",
      viewport: "phone-short",
      domRoots: [],
    })
    const { page } = room
    const card = cardOf(page)
    await card.waitFor()
    await expect(page.locator('[data-region="main"] [aria-busy="true"]')).toHaveCount(0)

    const [main, character, cardBox, question, dispatch] = await Promise.all([
      measure(page.locator('[data-region="main"]')),
      measure(page.locator('[data-region="character"]')),
      measure(card),
      measure(card.locator('[class*="pending-ask-card-question"]')),
      measure(page.locator('[data-region="dispatch"]')),
    ])
    expect(main.bottom, "本文の下端が立ち絵の段の上端を越えない").toBeLessThanOrEqual(character.top)
    expect(main.height, "本文の高さ").toBeGreaterThanOrEqual(28)
    expect(character.scrollHeight, "立ち絵の段の中身が行からはみ出さない").toBeLessThanOrEqual(
      character.clientHeight,
    )
    expect(character.bottom, "立ち絵の段の下端がカードの上端を越えない").toBeLessThanOrEqual(
      cardBox.top,
    )
    expect(cardBox.bottom, "カードの下端が入力欄の上端を越えない").toBeLessThanOrEqual(dispatch.top)
    expect(question.bottom, "問いがカードの中に見える").toBeLessThanOrEqual(cardBox.bottom)
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }))
    expect(overflow).toEqual({ x: 0, y: 0 })
  })

  test("700x450 の背の低い画面では、最初の答えがカードの中に見え、カードは入力欄の上に収まり、本文は 28px 残り、ページは横にも縦にもスクロールしない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-zoomed",
      scene: "phone-inquiry-pick",
      viewport: "narrow-short",
      domRoots: [],
    })
    const { page } = room
    const card = cardOf(page)
    await card.waitFor()
    await expect(page.locator('[data-region="main"] [aria-busy="true"]')).toHaveCount(0)

    const [main, cardBox, firstAnswer, dispatch] = await Promise.all([
      measure(page.locator('[data-region="main"]')),
      measure(card),
      measure(card.getByRole("button", { name: /まとめて張り替える/ })),
      measure(page.locator('[data-region="dispatch"]')),
    ])
    expect(main.height, "本文の高さ").toBeGreaterThanOrEqual(28)
    expect(firstAnswer.top, "最初の答えの上端がカードの中にある").toBeGreaterThanOrEqual(
      cardBox.top,
    )
    expect(firstAnswer.bottom, "最初の答えの下端がカードの中にある").toBeLessThanOrEqual(
      cardBox.bottom,
    )
    expect(cardBox.bottom, "カードの下端が入力欄の上端を越えない").toBeLessThanOrEqual(dispatch.top)
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }))
    expect(overflow).toEqual({ x: 0, y: 0 })
  })

  test("320x256（400% 拡大相当）では、頭を画面の外へ送り、問いと最初の答えがカードの中に見えて押せ、文書も #app も横に転がらない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-reflow",
      scene: "phone-inquiry-pick",
      viewport: "reflow",
      domRoots: [],
    })
    const { page } = room
    const card = cardOf(page)
    await card.waitFor()
    await expect(page.locator('[data-region="main"] [aria-busy="true"]')).toHaveCount(0)

    for (const target of [
      card.locator('[class*="pending-ask-card-question"]'),
      card.getByRole("button", { name: /まとめて張り替える/ }),
    ]) {
      await expect.poll(() => reachableIn(target, card)).toBe(true)
    }
    const overflowX = await page.evaluate(() =>
      [document.documentElement, document.getElementById("app")].map((element) =>
        element === null ? -1 : element.scrollWidth - element.clientWidth,
      ),
    )
    expect(overflowX).toEqual([0, 0])
  })

  test("320x256 の複数選択で、答え待ちのあとにターンが終わってレポートへ替わっても、カードの下端と「任せる」の下端が画面の中に収まる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-reflow-multi",
      scene: "question-multi",
      viewport: "reflow",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    const { page } = room
    await page.locator('[data-main-view-content="report"]').waitFor()
    // turn-finished が届いてから中身を替えた送りが走るまでに描画の間があるので、送りが済んだあとを測る。
    await nextAnimationFrame(page)
    await nextAnimationFrame(page)

    const card = cardOf(page)
    const [cardBox, entrust, innerHeight] = await Promise.all([
      measure(card),
      measure(card.getByRole("button", { name: "任せる" })),
      page.evaluate(() => window.innerHeight),
    ])
    expect(cardBox.bottom, "カードの下端が画面の下端を越えない").toBeLessThanOrEqual(innerHeight)
    expect(entrust.bottom, "「任せる」の下端が画面の下端を越えない").toBeLessThanOrEqual(
      innerHeight,
    )
  })

  test("390x844 の複数選択で入力欄にフォーカスし、キーボードのぶん 390x500 に縮めても、問いと「これで答える」「任せる」がカードの中で押せ、最後の選ぶ行へはカードの中を転がして届き、ページはスクロールしない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-keyboard",
      scene: "question-multi",
      viewport: "phone",
      touch: true,
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    const { page } = room
    const card = cardOf(page)
    await page.locator('[data-region="dispatch"] textarea').click()
    await room.resize(VIEWPORTS["phone-keyboard"])

    const decisions = [
      card.getByRole("button", { name: "これで答える" }),
      card.getByRole("button", { name: "任せる" }),
    ]
    for (const target of [card.locator('[class*="pending-ask-card-question"]'), ...decisions]) {
      await expect.poll(() => reachableIn(target, card)).toBe(true)
    }
    const last = card.getByRole("button", { name: /C案/ })
    await last.scrollIntoViewIfNeeded()
    await expect.poll(() => reachableIn(last, card)).toBe(true)
    for (const target of decisions) {
      expect(await reachableIn(target, card), "決める口は選ぶ行と一緒に転がらない").toBe(true)
    }
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }))
    expect(overflow).toEqual({ x: 0, y: 0 })

    await last.click()
    await expect(last).toHaveAttribute("aria-pressed", "true")
  })

  test("「詳しく」の板に1列の形が出て、板の中も横に転がらず、選んで「これで答える」で答えると板が閉じる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-brief-sheet",
      scene: "phone-inquiry-pick",
      viewport: "phone",
      domRoots: [],
    })
    const { page } = room
    await cardOf(page).getByRole("button", { name: "詳しく" }).click()
    const sheet = page.locator("dialog[open]")
    await sheet.waitFor()

    const detail = sheet.getByRole("group", { name: / の詳細$/ })
    expect(await detail.count()).toBe(0)
    await sheet.getByRole("radio", { name: /まとめて張り替える/ }).click()
    await detail.waitFor()
    await expect
      .poll(async () => {
        const [last, panel] = await Promise.all([
          sheet.getByRole("radio", { name: /やめておく/ }).boundingBox(),
          detail.boundingBox(),
        ])
        return last !== null && panel !== null && panel.y >= last.y + last.height
      })
      .toBe(true)
    const overflow = await page.evaluate(() => {
      const body = document.querySelector('dialog[open] [class*="bottom-sheet-body"]')
      return {
        sheet: body === null ? -1 : body.scrollWidth - body.clientWidth,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    expect(overflow).toEqual({ sheet: 0, page: 0 })

    await sheet.getByRole("radio", { name: /1件ずつ確かめる/ }).click()
    await sheet.getByRole("button", { name: "これで答える" }).click()

    await room.waitForEvent("pending-changed", 2)
    await expect.poll(() => page.locator("dialog[open]").count()).toBe(0)
    await expect.poll(() => cardOf(page).count()).toBe(0)
  })

  test("答えると、答えたカードの下端の「答え直す」は押せる高さが 44px あり、立ち絵の段より上に見え、ページは横にスクロールしない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-inquiry-redo",
      scene: "phone-inquiry-pick",
      viewport: "phone",
      domRoots: [],
    })
    const { page } = room
    await cardOf(page)
      .getByRole("button", { name: /1件ずつ確かめる/ })
      .click()
    await room.waitForEvent("pending-changed", 2)
    await expect(page.locator('[data-region="main"] [aria-busy="true"]')).toHaveCount(0)

    const redo = page.locator('[data-region="main"]').getByRole("button", { name: "答え直す" })
    await expect(redo).toHaveCount(1)
    await redo.scrollIntoViewIfNeeded()
    const [button, character] = await Promise.all([
      measure(redo),
      measure(page.locator('[data-region="character"]')),
    ])
    expect(button.height, "押せる高さ").toBeGreaterThanOrEqual(44)
    expect(button.bottom, "「答え直す」の下端が立ち絵の段の上端を越えない").toBeLessThanOrEqual(
      character.top,
    )
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
  })
})
