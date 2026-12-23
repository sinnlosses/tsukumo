import type { Locator } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch", "character"] as const satisfies readonly E2eRegion[]

// 流れ: 狭い画面の入力欄（390x844 で ＋・丸ボタン・＋ の面・■ の確かめのカードの押せる大きさが 40〜44 に収まる・
//   キーボードを模した低いビューポートでも入力欄がビューポートに収まる）
// 場面: `phone-layout`。期待値は撮らない
// 残す理由: 実寸（押せる大きさ・ビューポートへの収まり）

const MIN_SIZE = 39.95
const MAX_SIZE = 44.05
const KEYBOARD_HEIGHT = 450
const SLIM_TAG_HEIGHT = 30
const HALF_TOUCH_REACH = 19.5
const SEAT_HOLD_MS = 800

/** 下の1行の札は見た目が 30px で、押す範囲は透明の余白で上下に足して 40px 以上ある。 */
async function expectSlimTagWithTouchReach(locator: Locator): Promise<void> {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.height).toBeCloseTo(SLIM_TAG_HEIGHT, 0)
  const centerX = (box?.x ?? 0) + (box?.width ?? 0) / 2
  const centerY = (box?.y ?? 0) + (box?.height ?? 0) / 2
  for (const offset of [-HALF_TOUCH_REACH, HALF_TOUCH_REACH]) {
    const hit = await locator.evaluate(
      (element, point) => element.contains(document.elementFromPoint(point.x, point.y)),
      { x: centerX, y: centerY + offset },
    )
    expect(hit).toBe(true)
  }
}

async function expectTouchSize(locator: Locator): Promise<void> {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.width).toBeGreaterThanOrEqual(MIN_SIZE)
  expect(box?.height).toBeGreaterThanOrEqual(MIN_SIZE)
  expect(box?.height).toBeLessThanOrEqual(MAX_SIZE)
}

test.describe("狭い画面の入力欄", () => {
  test("390x844 で ＋・■ は高さ 30 の札で押す範囲は 40 あり、＋ の面・■ の確かめのカードの押せる大きさが 40〜44 に収まり、＋ の面は Esc・外側で閉じると ＋ へ、行を選ぶと入力欄へフォーカスが行き、■ は確かめてから止める。キーボードを模した低いビューポートでも入力欄がビューポートに収まる", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "phone-composer-size",
      scene: "phone-layout",
      viewport: "phone",
      touch: true,
      domRoots: [],
    })
    const { page } = room
    const stop = page.getByRole("button", { name: "中断する" })
    await stop.waitFor()

    await expectSlimTagWithTouchReach(page.getByRole("button", { name: "添える", exact: true }))
    await expectSlimTagWithTouchReach(stop)
    const viewportContent = await page.locator('meta[name="viewport"]').getAttribute("content")
    expect(viewportContent).toContain("viewport-fit=cover")
    expect(viewportContent).toContain("interactive-widget=resizes-content")

    const attach = page.getByRole("button", { name: "添える", exact: true })
    await attach.click()
    const sheet = page.getByRole("group", { name: "添える" })
    for (const name of ["ファイルを添える", "/ コマンド", "@ ファイル"]) {
      await expectTouchSize(sheet.getByRole("button", { name }))
    }
    await page.keyboard.press("Escape")
    await expect(attach).toBeFocused()

    await attach.click()
    await sheet.waitFor()
    await page.mouse.click(195, 300)
    await sheet.waitFor({ state: "hidden" })
    await expect(attach).toBeFocused()

    await attach.click()
    const chooser = page.waitForEvent("filechooser")
    await sheet.getByRole("button", { name: "ファイルを添える" }).click()
    await chooser
    await expect(page.getByRole("textbox")).toBeFocused()

    // ■ に替わった直後の押下は数えないので、凍らせた時計を保留の分だけ進めてから押す。
    await page.clock.runFor(SEAT_HOLD_MS)
    await stop.click()
    await expectTouchSize(page.getByRole("button", { name: "止める", exact: true }))
    await expectTouchSize(page.getByRole("button", { name: "続ける", exact: true }))
    await page.getByRole("button", { name: "続ける", exact: true }).click()
    expect(await page.getByRole("button", { name: "止める", exact: true }).count()).toBe(0)

    const balloon = page.locator('[data-region="character"]').getByRole("button", {
      name: /^その前に/u,
    })
    await balloon.waitFor()
    expect(await balloon.isVisible()).toBe(true)

    await room.resize({ width: 390, height: KEYBOARD_HEIGHT })
    const field = page.getByRole("textbox")
    await field.focus()
    await page.waitForFunction(
      (expected) => document.scrollingElement?.scrollHeight === expected,
      KEYBOARD_HEIGHT,
    )

    expect(await balloon.isVisible()).toBe(false)
    const box = await field.boundingBox()
    expect(box).not.toBeNull()
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(KEYBOARD_HEIGHT)
    expect(box?.y).toBeGreaterThanOrEqual(0)
  })
})
