import type { Locator } from "playwright-core"

import { fictionalPng } from "../../scripts/capture/lib/fictional-png.ts"
import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: レポートの画像の寸法（縦長の画像が高さの上限に当たっても属性の縦横比のまま描かれる・
//   読み込みの前後で画像の次の要素の位置が動かない）
// 場面: `report-tall-figure`（縦長の画像の描画の比）・`report-image`（読み込みの前後の位置）
// 残す理由: 実寸（寸法は実ブラウザでしか測れない。期待値は撮らず、判定は `expect` に書く）

const REPORT_IMAGE_ROUTE = "**/report-image/**"

test.describe("レポートの画像の寸法", () => {
  test("縦長の画像は高さの上限に当たっても、属性の縦横比のまま描かれる", async ({ run }) => {
    const room = await run.open({
      scenario: "image-layout-tall",
      scene: "report-tall-figure",
      viewport: "phone",
      domRoots: ["main"],
      cwdFiles: [{ path: "report-image-fixture/tall.png", content: fictionalPng(180, 900) }],
    })

    await room.waitForEvent("turn-finished")
    const image = room.page.getByRole("figure", { name: /架空の縦に長い画面/u }).locator("img")
    await image.waitFor()
    await expect.poll(() => naturalWidthOf(image)).toBeGreaterThan(0)

    const box = await image.boundingBox()
    expect(box).not.toBeNull()
    const { width, height } = box ?? { width: 0, height: 0 }
    // 高さの上限（70cqh）に当たっている（当たらないと比の崩れる条件が成り立たない）。
    expect(height).toBeLessThan(900)
    // 潰れると比は倍近く外れる。幅が数十 px なので、画素の丸めの分だけ余裕を持たせる。
    expect(Math.abs(width / height - 180 / 900) / (180 / 900)).toBeLessThan(0.05)
  })

  test("画像の読み込みの前後で、画像の次の要素の位置が動かない", async ({ run }) => {
    let release: () => void = () => undefined
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    const room = await run.open({
      scenario: "image-layout-shift",
      scene: "report-image",
      viewport: "wide",
      domRoots: ["main"],
      cwdFiles: [{ path: "report-image-fixture/after.png", content: fictionalPng(8, 4) }],
      preparePage: async (page) => {
        await page.route(REPORT_IMAGE_ROUTE, async (route) => {
          await released
          await route.continue()
        })
      },
    })

    // 確定を待つ草稿にも同じ画像が出る。草稿から記録の紙へ替わる前に測らないよう、ターンの終わりを待ってから測る。
    await room.waitForEvent("turn-finished")
    const image = room.page
      .getByRole("figure", { name: /架空の札の見出しが 21px になった画面/u })
      .locator("img")
    await image.waitFor()
    const before = await nextElementTop(image)
    expect(await naturalWidthOf(image)).toBe(0)

    release()
    await expect.poll(() => naturalWidthOf(image)).toBeGreaterThan(0)
    const after = await nextElementTop(image)
    expect(after).toBeCloseTo(before, 0)
  })
})

function naturalWidthOf(image: Locator): Promise<number> {
  return image.evaluate((element) =>
    element instanceof HTMLImageElement ? element.naturalWidth : 0,
  )
}

/** 画像から祖先をたどって最初に見つかる「次の兄弟」の、ビューポートの上端からの位置。 */
function nextElementTop(image: Locator): Promise<number> {
  return image.evaluate((element) => {
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      if (node.nextElementSibling !== null) {
        return node.nextElementSibling.getBoundingClientRect().top
      }
    }
    return Number.NaN
  })
}
