import type { Locator, Page } from "@playwright/test"

import { fictionalPng } from "../../scripts/capture/lib/fictional-png.ts"
import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test, VIEWPORTS } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: お伺い（許可と質問をマウスとキーボードで答える・カードが本文の末尾に出てビューポートの外のあいだ「お伺い ↓」で戻れる・
//   1024 で「次へ」をスクロールせずに押せる・添え書き付きの質問が広いビューポートの2列から狭いビューポートの1列になる・
//   「広げる」の板で答える・preview の手元の画像）
// 場面: 許可は `permission`（本文が長くカードがビューポートの外に出る場合は `inquiry-below-body`）。
//   質問は `question-pair`（単一選択が1問ずつ）・`question-long`（長いラベルと長い説明）・`question-preview`（選択肢ごとの比較）・
//   `question-preview-image`（preview に書いた手元の画像と、描かない画像）・
//   `question-brief`（添え書き付き。広いビューポートの2列から、ビューポートを狭めてカードの1列へ）・
//   `question-multi`（複数選択。入力欄にフォーカスしたままビューポートを低くする）。
//   どの場面も答え待ちを出したまま、答えると次の `pending-changed` が流れる
// 残す理由: 流れ（4.1 `canUseTool`）。実寸（当たり判定）・往復（格納先の画像）

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("お伺い", () => {
  test("許可は、カードを選んで「これで答える」を押すと答えが流れ、札が消える（マウス）", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-permission-mouse",
      scene: "permission",
      viewport: "wide",
      domRoots: ["main", "dispatch"],
    })

    // 場面の手が流れ終わってから押す（押して流れる `pending-changed` を場面の手と競わせない）。
    // ターンの終わりのあとに駆動が流す `setting-confirmed` まで待つ（答えの応答と届く順を競わせない）。
    await room.waitForEvent("turn-finished")
    await room.waitForEvent("setting-confirmed")
    const inquiry = inquiryOf(room.page)
    await inquiry.getByRole("radio", { name: /許可/ }).click()
    await inquiry.getByRole("button", { name: /これで答える/ }).click()
    await room.waitForEvent("pending-changed", 2)
    await expect.poll(() => inquiry.count()).toBe(0)
    await room.settleAndMatchPickedWithMessages(ELAPSED_MS)
  })

  test("カードは本文の末尾に出て、ビューポートの外のあいだ下端の「お伺い ↓」を押すとカードがビューポートに入り、ボタンが消える", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-below-body",
      scene: "inquiry-below-body",
      viewport: "medium",
      domRoots: ["main"],
    })
    const main = room.page.locator('[data-region="main"]')
    const inquiry = inquiryOf(room.page)
    const jump = room.page.getByRole("button", { name: "お伺い ↓" })

    await room.waitForPending("fake-below-body-1")
    // 届くと札まで送られ、札は本文（最後の中間レポート）より下にある。
    await expect.poll(() => insideOf(inquiry, main)).toBe(true)
    const [lastReport, card] = await Promise.all([
      main.getByText("八つ目の段で架空の仕上げを終えた").boundingBox(),
      inquiry.boundingBox(),
    ])
    expect(lastReport !== null && card !== null && card.y > lastReport.y).toBe(true)
    expect(await jump.count()).toBe(0)

    await main.evaluate((element) => {
      element.scrollTop = 0
    })
    await expect.poll(() => jump.count()).toBe(1)
    expect(await insideOf(inquiry, main)).toBe(false)

    await jump.click()
    await expect.poll(() => insideOf(inquiry, main)).toBe(true)
    await expect.poll(() => jump.count()).toBe(0)
  })

  test("質問は、カードを選んで「次へ」「これで答える」で1問ずつ答える（マウス）", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-question-mouse",
      scene: "question-pair",
      viewport: "wide",
      domRoots: ["main"],
    })

    // 場面の手が流れ終わってから触る（触っているあいだに本文とターンの終わりを届かせない）。
    await room.waitForEvent("turn-finished")
    const inquiry = inquiryOf(room.page)
    await inquiry.getByText("道具B（架空）").click()
    await inquiry.getByRole("button", { name: /次へ/ }).click()
    await expect.poll(() => inquiry.textContent()).toContain("2 / 2")
    await inquiry.getByText("土台（架空）").click()
    await inquiry.getByRole("button", { name: /これで答える/ }).click()

    await room.waitForEvent("question-answered")
    await expect.poll(() => inquiry.count()).toBe(0)
  })

  test("質問は、空の入力欄の ↑ で選択肢へ移り、数字キーと Enter で答えられ、Esc で入力欄へ戻る（キーボード）", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-question-keyboard",
      scene: "question-pair",
      viewport: "wide",
      domRoots: ["main"],
    })

    await room.waitForEvent("turn-finished")
    const inquiry = inquiryOf(room.page)
    const answer = room.page.getByPlaceholder("選択肢以外の答えを書く…")

    await answer.focus()
    await room.page.keyboard.press("ArrowUp")
    await expect(inquiry.getByRole("radio").first()).toBeFocused()
    await room.page.keyboard.press("Escape")
    await expect(answer).toBeFocused()

    await room.page.keyboard.press("ArrowUp")
    await room.page.keyboard.press("2")
    await room.page.keyboard.press("Enter")
    await expect.poll(() => inquiry.textContent()).toContain("2 / 2")
    await room.page.keyboard.press("1")
    await room.page.keyboard.press("Enter")

    await room.waitForEvent("question-answered")
    await expect.poll(() => inquiry.count()).toBe(0)
  })

  // 場面の最後の手（`question-long` は本文のあとのターンの終わり、`question-preview` はセリフ）まで待ってから測る。
  for (const [scenario, scene, lastStep] of [
    ["inquiry-question-long-medium", "question-long", { kind: "turn-finished", occurrence: 1 }],
    ["inquiry-question-preview-medium", "question-preview", { kind: "speech", occurrence: 2 }],
  ] as const) {
    test(`${scenario}: 札の「次へ」「これで答える」はメインビューの中にあり、転がさずに押せる`, async ({
      run,
    }) => {
      const room = await run.open({ scenario, scene, viewport: "medium", domRoots: ["main"] })
      await room.waitForEvent(lastStep.kind, lastStep.occurrence)
      const main = room.page.locator('[data-region="main"]')
      const answer = inquiryOf(room.page).getByRole("button", { name: /次へ|これで答える/ })

      await expect.poll(() => insideOf(answer, main)).toBe(true)
      expect(await hitsAtCenter(answer)).toBe(true)
    })
  }

  test("768x1024 の複数選択で入力欄にフォーカスし、キーボードのぶん 768x640 に縮めても、札の「これで答える」はメインビューの中にあり、転がさずに押せる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-question-multi-keyboard",
      scene: "question-multi",
      viewport: "tablet",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    const main = room.page.locator('[data-region="main"]')
    const answer = inquiryOf(room.page).getByRole("button", { name: /これで答える/ })
    await expect.poll(() => insideOf(answer, main)).toBe(true)

    await room.page.locator('[data-region="dispatch"] textarea').click()
    await room.resize(VIEWPORTS["tablet-keyboard"])

    // 縮める前の配置のままの値で通らないよう、メインビューが縮んだのを見てから、収まりと当たり判定を同じ回で読む。
    await expect
      .poll(async () => (await main.boundingBox())?.height ?? Infinity)
      .toBeLessThanOrEqual(VIEWPORTS["tablet-keyboard"].height)
    await expect
      .poll(async () => (await insideOf(answer, main)) && (await hitsAtCenter(answer)))
      .toBe(true)
  })

  test("添え書き付きの質問は、広いビューポートで左に選択肢・右に詳細の2列になり、選び替えで詳細が替わり、Enter で次へ進む", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-question-brief-wide",
      scene: "question-brief",
      viewport: "ultrawide",
      domRoots: ["main"],
    })
    const inquiry = inquiryOf(room.page)
    const detail = inquiry.getByRole("group", { name: /の詳細$/ })

    // 触る前は詳細を出さず、比べる表も出さず、案内の1行だけを出す。
    await expect(inquiry.getByText("選択肢を押すと詳細が出ます")).toBeVisible()
    expect(await inquiry.locator("details table").count()).toBe(0)
    expect(await detail.count()).toBe(0)
    expect(await inquiry.getByText("⚠ 戻せない").count()).toBe(1)

    // 札へ送る転がしが終わるまで位置は動くので、比べる箱はどれも同じ回の poll で読み直す。
    await expect
      .poll(async () => {
        const tops = await Promise.all(
          [
            inquiry.getByText("聞く理由", { exact: true }),
            inquiry.getByText("事実", { exact: true }),
            inquiry.getByText("おすすめの理由", { exact: true }),
            inquiry.getByRole("radio", { name: /A に置く/ }),
          ].map(async (target) => (await target.boundingBox())?.y ?? -1),
        )
        return tops.every((top, index) => top >= 0 && top >= (tops[index - 1] ?? 0))
      })
      .toBe(true)
    for (const mark of ["確かめた", "写した", "確度 高"]) {
      await expect(inquiry.getByText(mark, { exact: true })).toBeVisible()
    }

    await inquiry.getByRole("radio", { name: /A に置く/ }).click()
    await expect.poll(() => detail.count()).toBe(1)
    await expect
      .poll(async () => {
        const [options, panel] = await Promise.all([
          inquiry.getByRole("radio", { name: /A に置く/ }).boundingBox(),
          detail.boundingBox(),
        ])
        return options !== null && panel !== null && panel.x > options.x + options.width
      })
      .toBe(true)
    // 詳細が出て札が伸びても、札は見える範囲に収まり、「次へ」は転がさずに押せる。
    const main = room.page.locator('[data-region="main"]')
    await expect.poll(() => insideOf(inquiry, main)).toBe(true)
    await expect
      .poll(() => insideOf(inquiry.getByRole("button", { name: /次へ/ }), main))
      .toBe(true)

    expect(await inquiry.locator("details table").count()).toBe(0)
    await expect.poll(() => detail.getAttribute("aria-label")).toBe("A に置く の詳細")
    // 図も preview も無い選択肢には詳細の欄が無く、説明は選択肢の行に出ている。
    await inquiry.getByRole("radio", { name: /C に移す/ }).click()
    await expect.poll(() => detail.count()).toBe(0)
    await expect(inquiry.getByText("架空の説明C")).toBeVisible()
    await inquiry.getByRole("radio", { name: /A に置く/ }).click()

    await room.resize(VIEWPORTS.compact)
    await expect.poll(() => detail.count()).toBe(1)
    await expect
      .poll(async () => {
        const [last, stackedPanel] = await Promise.all([
          inquiry.getByRole("radio", { name: /C に移す/ }).boundingBox(),
          detail.boundingBox(),
        ])
        return last !== null && stackedPanel !== null && stackedPanel.y >= last.y + last.height
      })
      .toBe(true)
    const overflow = await inquiry.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    await room.page.keyboard.press("Enter")
    await expect.poll(() => inquiry.textContent()).toContain("2 / 2")
  })

  test("札の「広げる」は同じ中身を画面いっぱいの板に出し、板の中で選んで答えると板が閉じ、Esc で閉じても選んだものは札に残る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-question-brief-board",
      scene: "question-brief",
      viewport: "wide",
      domRoots: ["main"],
    })
    const card = inquiryOf(room.page)
    const board = room.page.getByRole("dialog", { name: "お伺い（広げた板）" })

    await card.getByRole("button", { name: "広げる" }).click()
    await expect.poll(() => board.count()).toBe(1)
    const box = await board.boundingBox()
    expect(box !== null && box.width > VIEWPORTS.wide.width - 40).toBe(true)

    await board.getByRole("radio", { name: /B に置く/ }).click()
    await room.page.keyboard.press("Escape")
    await expect.poll(() => board.count()).toBe(0)
    await expect(card.getByRole("radio", { name: /B に置く/ })).toBeChecked()

    await card.getByRole("button", { name: "広げる" }).click()
    await board.getByRole("button", { name: /次へ/ }).click()
    await expect.poll(() => board.textContent()).toContain("2 / 2")
    await board.getByRole("radio").first().click()
    await board.getByRole("button", { name: /これで答える/ }).click()

    await room.waitForEvent("question-answered")
    await expect.poll(() => board.count()).toBe(0)
    await expect.poll(() => card.count()).toBe(0)
  })

  test("preview に書いた手元の画像は棚の経路で札の中に出て、外部の URL・data:・置いていない画像は「画像を出せない」の札になる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "inquiry-question-preview-image",
      scene: "question-preview-image",
      viewport: "wide",
      domRoots: ["main"],
      // preview が指す画像（置いていないほうの画像は置かない）。
      cwdFiles: [
        { path: "report-image-fixture/after.png", content: fictionalPng(8, 4) },
        { path: "report-image-fixture/tall.png", content: fictionalPng(4, 40) },
      ],
    })

    await room.waitForPending("fake-ask-preview-image")
    const inquiry = inquiryOf(room.page)
    // 詳細のサーフェスに出るのは選んでいる選択肢の preview だけなので、画像のある選択肢を順に選ぶ。
    for (const [choice, alt] of [
      [/横長の案/, "架空の横長の画面"],
      [/縦長の案/, "架空の縦長の画面"],
    ] as const) {
      await inquiry.getByRole("radio", { name: choice }).click()
      const image = inquiry.getByAltText(alt)
      expect(await image.getAttribute("src")).toMatch(
        /^\/report-image\/fake-ask-preview-image\/report-image-fixture%2F/,
      )
      await expect
        .poll(() =>
          image.evaluate((element) =>
            element instanceof HTMLImageElement ? element.naturalWidth : 0,
          ),
        )
        .toBeGreaterThan(0)
    }
    for (const [choice, names] of [
      [/外の画像の案/, ["架空の外部の画像", "架空の埋め込みの画像"]],
      [/置いていない画像の案/, ["架空の置いていない画像"]],
    ] as const) {
      await inquiry.getByRole("radio", { name: choice }).click()
      for (const name of names) {
        await expect
          .poll(() => inquiry.getByRole("img", { name }).evaluate((e) => e.tagName))
          .toBe("SPAN")
      }
    }
    await room.settleAndMatchPicked(ELAPSED_MS)
  })
})

function inquiryOf(page: Page): Locator {
  return page.getByRole("region", { name: "お伺い" })
}

/** 要素の中心を押すとその要素に届くか（ほかの領域に覆われていないか）。 */
async function hitsAtCenter(target: Locator): Promise<boolean> {
  return target.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const found = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return found !== null && element.contains(found)
  })
}

/** `inner` の矩形が `outer` の矩形に収まっているか（転がり終わるのを poll で待つ）。 */
async function insideOf(inner: Locator, outer: Locator): Promise<boolean> {
  const [innerBox, outerBox] = await Promise.all([inner.boundingBox(), outer.boundingBox()])
  if (innerBox === null || outerBox === null) {
    return false
  }
  return (
    innerBox.y >= outerBox.y &&
    innerBox.y + innerBox.height <= outerBox.y + outerBox.height &&
    innerBox.x >= outerBox.x &&
    innerBox.x + innerBox.width <= outerBox.x + outerBox.width
  )
}
