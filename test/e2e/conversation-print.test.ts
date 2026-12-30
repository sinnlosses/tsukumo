import { fictionalPng } from "../../scripts/capture/lib/fictional-png.ts"
import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"
import { nextAnimationFrame } from "./scenario-wait.ts"
import { reopenAllTurns, TURN_FOLD_ROOM } from "./turn-fold-procedure.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

const TURN_FOLD_PRINT_ROOM = {
  ...TURN_FOLD_ROOM,
  scenario: "conversation-print-turn-fold",
  viewport: "large",
} as const

// 流れ: 会話の画面の印刷（印刷では読んでいるやり取りの最終レポートの紙だけが残り、文書が紙の高さまで伸びる・
//   全文が並んでいても紙は読んでいる1件だけ・畳んだやり取りを読んでいるときは案内の1行だけ）
// 場面: `report-tall-figure`・`turn-fold`。期待値は撮らず、`emulateMedia` の print で紙の外の見え方と文書の高さを測る
// 残す理由: 実寸（`@media print` の当たりと流れる高さは実ブラウザでしか測れない）

test("印刷では紙の外が落ち、文書が紙の高さまで伸びる", async ({ run }) => {
  const room = await run.open({
    scenario: "conversation-print",
    scene: "report-tall-figure",
    viewport: "wide",
    domRoots: [],
    cwdFiles: [{ path: "report-image-fixture/tall.png", content: fictionalPng(180, 900) }],
  })
  await room.waitForEvent("turn-finished")

  await room.page.emulateMedia({ media: "print" })
  const printed = await room.page.evaluate(() => {
    const paper = document.querySelector('[data-print="paper"]')
    if (paper === null) {
      return undefined
    }
    const outside = [...document.body.querySelectorAll("*")].filter(
      (element) =>
        !paper.contains(element) &&
        !element.contains(paper) &&
        element.checkVisibility() &&
        element.getBoundingClientRect().height > 0,
    )
    return {
      outside: outside.map((element) => element.tagName),
      paperHeight: paper.getBoundingClientRect().height,
      documentHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
    }
  })

  expect(printed?.outside).toEqual([])
  expect(printed?.paperHeight).toBeGreaterThan(printed?.viewportHeight ?? Infinity)
  expect(printed?.documentHeight).toBeGreaterThanOrEqual(printed?.paperHeight ?? Infinity)
})

test("全文が並んでいても、紙は読んでいるやり取りの1件だけになる", async ({ run }) => {
  const page = await reopenAllTurns(await run.open(TURN_FOLD_PRINT_ROOM))
  const outline = page.getByRole("navigation", { name: "やり取り" })
  const mark = outline.locator('[aria-current="true"]')
  await outline.getByRole("button", { name: /架空の依頼9(?!\d)/ }).click()
  await expect(mark).toHaveAccessibleName(/架空の依頼9(?!\d)/)

  await page.emulateMedia({ media: "print" })

  const paper = page.locator('[data-print="paper"]:visible')
  await expect(paper).toHaveCount(1)
  await expect(paper).toContainText("架空の9番目の段落1")
  await expect(page.getByText(/架空の(8|10)番目/).filter({ visible: true })).toHaveCount(0)
  // 印刷の組みでは欄が隠れるので、隠れた要素も含めて引く。
  await nextAnimationFrame(page)
  await expect(
    page
      .getByRole("navigation", { name: "やり取り", includeHidden: true })
      .locator('[aria-current="true"]'),
  ).toContainText("架空の依頼9")
})

test("畳んだやり取りを読んでいるときの印刷は、全文を開くよう案内する1行だけになる", async ({
  run,
}) => {
  const page = await reopenAllTurns(await run.open(TURN_FOLD_PRINT_ROOM))
  const mark = page.getByRole("navigation", { name: "やり取り" }).locator('[aria-current="true"]')
  await page.locator('main[data-region="main"]').hover()
  await page.mouse.wheel(0, -100_000)
  await expect(mark).toHaveAccessibleName(/架空の依頼1(?!\d)/)

  await page.emulateMedia({ media: "print" })

  await expect(page.locator('[data-print="paper"]')).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => document.body.innerText.trim()))
    .toBe("読んでいるやり取りは畳んであるため印刷できない。全文を開いてから印刷する")
})
