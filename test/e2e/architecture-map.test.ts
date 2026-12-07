import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import {
  sampleLanedMap,
  sampleMap,
  sampleMeasuredMap,
} from "../server/architecture-map/sample-map.ts"
import { expect, test } from "./room-fixture.ts"
import { advanceClockUntilVisible } from "./scenario-wait.ts"

export const WATCHED_REGIONS = [
  "sidebar",
  "main",
  "dispatch",
] as const satisfies readonly E2eRegion[]

// 流れ: アーキテクチャの地図（サイドバーの地図のタブから広げ、箱を押して潜り、拡大し、地のドラッグで動かし、パンくずで戻り、⎋ で閉じる）
// 場面: 名指し無し（`none`）。cwd に架空の `.architecture-map.json` を置く
// 残す理由: 往復・実寸
// 流れ: 広げた地図で選んだモジュールの横の「このモジュールについて聞く」で入力欄にモジュールのバッジを付けて送ると、利用者の吹き出しに同じバッジが出る
//   兆候のレイヤーの「兆候について聞く」は、入力欄にバッジと下書きを入れて送らない
// 場面: 名指し無し（`none`）。cwd に架空の `.architecture-map.json` を置く。期待値は撮らず、バッジの数と字で判定する
// 残す理由: 流れ
//
// 1本目は区画のある地図、2本目は区画の無い地図。
// 判定は倍率と位置の数値なので、期待値のファイルには撮らず `expect` に書く。

test.describe("アーキテクチャの地図", () => {
  test("地図のタブから広げ、潜り、拡大し、動かし、パンくずで戻り、⎋ で閉じる", async ({ run }) => {
    const room = await run.open({
      scenario: "architecture-map",
      scene: "none",
      viewport: "wide",
      domRoots: ["sidebar"],
      cwdFiles: [{ path: ".architecture-map.json", content: JSON.stringify(sampleLanedMap()) }],
    })
    const page = room.page

    // 時計を止めているので、問い合わせの結果を React へ渡す setTimeout が進まない。タブが出るまで進める。
    const mapTab = page.getByRole("tab", { name: "地図" })
    await advanceClockUntilVisible(page, mapTab)
    await mapTab.click()

    // レイヤーを理由へ替えると、説明の枠の中身が決定の記録の一覧に替わる（広げた地図と状態を共有するので、構造へ戻す）
    const layers = page.getByRole("radiogroup", { name: "レイヤー" })
    await layers.getByRole("radio", { name: "理由" }).click()
    await expect(page.getByText("決定の記録のあるモジュール")).toBeVisible()
    await layers.getByRole("radio", { name: "構造" }).click()
    await expect(page.getByText("決定の記録のあるモジュール")).toBeHidden()

    await page.getByRole("button", { name: "広げる" }).click()

    const surface = page.getByRole("dialog", { name: "アーキテクチャの地図" })
    await surface.waitFor()
    await expect(surface.getByText("このリポジトリは何で")).toBeVisible()

    await surface.getByRole("button", { name: "アプリ", exact: true }).click()
    await expect(surface.getByRole("button", { name: "app/view" })).toBeVisible()
    await expect(surface.getByText("この機能は何を受け持ち")).toBeVisible()
    await expect(surface.getByText("アプリの中", { exact: true })).toBeVisible()

    const content = surface.getByTestId("architecture-map-stage").locator("> div").first()
    const scaleOf = async () => Number(await content.getAttribute("data-scale"))
    const before = await scaleOf()
    await surface.getByRole("button", { name: "拡大" }).click()
    await expect.poll(scaleOf).toBeGreaterThan(before)

    // トラックパッドのピンチ（ctrlKey 付きの wheel）は地図だけを拡大し、ブラウザのページ拡大へは渡さない
    const beforePinch = await scaleOf()
    const pinchHandled = await surface.getByTestId("architecture-map-stage").evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return !element.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: -20,
          ctrlKey: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    expect(pinchHandled).toBe(true)
    await expect.poll(scaleOf).toBeGreaterThan(beforePinch)

    const transformBefore = await content.evaluate((element) => element.style.transform)
    const stage = await surface.getByTestId("architecture-map-stage").boundingBox()
    if (stage === null) {
      throw new Error("地図の枠の位置が取れない")
    }
    // 左上は選んだ箱の欄が占めるので、右上の空きから動かす
    const startX = stage.x + stage.width - 120
    await page.mouse.move(startX, stage.y + 20)
    await page.mouse.down()
    await page.mouse.move(startX - 70, stage.y + 60, { steps: 4 })
    await page.mouse.up()
    await expect
      .poll(() => content.evaluate((element) => element.style.transform))
      .not.toBe(transformBefore)

    await surface
      .getByRole("navigation", { name: "地図の段" })
      .getByRole("button", { name: "全体" })
      .click()
    await expect(surface.getByRole("button", { name: "server", exact: true })).toBeVisible()
    await expect(surface.getByRole("button", { name: "app/view" })).toBeHidden()

    await page.keyboard.press("Escape")
    await expect(surface).toBeHidden()
  })

  test("広げた地図で選んだ箱から「このモジュールについて聞く」でバッジを付けて送ると、利用者の吹き出しに同じバッジが出る", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "architecture-map",
      scene: "none",
      viewport: "wide",
      domRoots: [],
      cwdFiles: [{ path: ".architecture-map.json", content: JSON.stringify(sampleMap()) }],
    })
    const page = room.page

    const mapTab = page.getByRole("tab", { name: "地図" })
    await advanceClockUntilVisible(page, mapTab)
    await mapTab.click()
    await expect(page.getByRole("button", { name: "このモジュールについて聞く" })).toHaveCount(0)
    await page.getByRole("button", { name: "広げる" }).click()

    const surface = page.getByRole("dialog", { name: "アーキテクチャの地図" })
    await surface.waitFor()
    await surface.getByRole("button", { name: "server", exact: true }).click()
    await surface.getByRole("button", { name: "このモジュールについて聞く" }).click()

    const composerBadge = page.getByTestId("map-box-badge")
    await expect(composerBadge).toHaveCount(1)

    await page.keyboard.press("Escape")
    const textArea = page.locator("textarea")
    await textArea.fill("このモジュールの役割を教えて（架空の依頼）")
    await textArea.press("Meta+Enter")

    await room.waitForEvent("request")
    await expect(page.getByTestId("map-box-badge")).toHaveCount(1)
    await expect(page.getByTestId("map-box-badge").first()).toContainText("server")
  })

  test("兆候のレイヤーで選んだモジュールの「兆候について聞く」を押すと、入力欄にバッジと下書きが入り、送られない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "architecture-map",
      scene: "none",
      viewport: "wide",
      domRoots: [],
      cwdFiles: [{ path: ".architecture-map.json", content: JSON.stringify(sampleMeasuredMap()) }],
    })
    const page = room.page

    const mapTab = page.getByRole("tab", { name: "地図" })
    await advanceClockUntilVisible(page, mapTab)
    await mapTab.click()
    await page.getByRole("radio", { name: "兆候" }).click()
    await expect(page.getByRole("button", { name: /兆候について聞く/ })).toHaveCount(0)

    await page.getByRole("button", { name: "広げる" }).click()
    const surface = page.getByRole("dialog", { name: "アーキテクチャの地図" })
    await surface.waitFor()
    await surface.getByRole("button", { name: "server", exact: true }).click()
    await page.keyboard.press("Escape")

    await page.getByRole("button", { name: /の兆候について聞く$/ }).click()

    await expect(page.getByTestId("map-box-badge")).toHaveCount(1)
    await expect(page.locator("textarea")).toHaveValue(/について聞きたい$/)
  })
})
