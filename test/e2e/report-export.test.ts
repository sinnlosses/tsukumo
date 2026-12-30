import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import type { Browser, Locator } from "playwright-core"

import { fictionalPng } from "../../scripts/capture/lib/fictional-png.ts"
import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { relativeLuminance } from "../../src/browser/utils/relative-luminance.ts"
import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import { expect, test, VIEWPORTS, type ScenarioRun } from "./room-fixture.ts"
import type { ScenarioRoom } from "./scenario-open.ts"
import { reopenAllTurns, TURN_FOLD_ROOM } from "./turn-fold-procedure.ts"

export const WATCHED_REGIONS = ["main"] as const satisfies readonly E2eRegion[]

// 流れ: 最終レポートの「HTML で保存」で外部の読み込みの無い HTML が1つ書かれ、知らせの1行に保存先のパスが出る・
//   書き出した採否の札「採る」は明るい環境・印刷でも地に対して読め、暗い環境では画面と同じ色になる・
//   複数のやり取りが並ぶ画面の「HTML で保存」と「広げる」は、押したやり取りのレポートだけを扱う
// 場面: `report-export`・`turn-fold`
// 残す理由: `expect` に書いた判定（書かれたファイルと DOM の写しは実ブラウザでしか確かめられない。期待値は撮らない）
//
// 「ブラウザで開く」「Finder で表示」は押さない（`open` を起こさない）。

const EXTERNAL_REFERENCE =
  /(?:src|href)="(?:https?:\/\/|\/report-image\/)|url\(\s*["']?(?:https?:\/\/|\/report-image\/)/u

const ADOPT_MARK = '[class*="report-option-adopt-mark"]'
const MIN_CONTRAST = 4.5

/** 書き出した文書を開く環境。明るい側の色は `print` と「暗くない環境」のどちらの条件でも当たる。 */
const EXPORT_VIEWS = [
  { name: "明るい環境の画面", colorScheme: "light", media: "screen" },
  { name: "暗い環境の印刷", colorScheme: "dark", media: "print" },
  { name: "暗い環境の画面", colorScheme: "dark", media: "screen" },
] as const

type ExportView = (typeof EXPORT_VIEWS)[number]

test.describe("最終レポートの HTML での書き出し", () => {
  test("押すと外部の読み込みの無い HTML が1つ書かれ、知らせの1行に保存先のパスが出る", async ({
    run,
  }) => {
    const { room, file, notice } = await saveReport(run)

    expect(file.endsWith(".html")).toBe(true)
    const html = await readFile(file, "utf8")
    expect(html).toMatch(/<img[^>]*src="data:image\/png;base64,/u)
    expect(html).not.toMatch(EXTERNAL_REFERENCE)

    await expect(notice).toContainText(file)
    expect(existsSync(join(room.userHome, "Downloads"))).toBe(false)
  })

  test("画面に入れずに保存しても、Chart は明るい環境用と暗い環境用の2枚の画で入る", async ({
    run,
    browser,
  }) => {
    const { file } = await saveReport(run)

    const context = await browser.newContext({ viewport: VIEWPORTS.wide })
    try {
      const page = await context.newPage()
      await page.goto(pathToFileURL(file).href)
      const sources = await page.evaluate(() =>
        ["light", "dark"].map(
          (scheme) =>
            document.querySelector<HTMLImageElement>(`img.report-export-chart-${scheme}`)?.src ??
            "",
        ),
      )
      const [light = "", dark = ""] = sources
      expect(light).toMatch(/^data:image\/png;base64,/u)
      expect(dark).toMatch(/^data:image\/png;base64,/u)
      expect(light).not.toBe(dark)
      expect(await page.locator("canvas").count()).toBe(0)
    } finally {
      await context.close()
    }
  })

  test("画面外の mermaid の図も SVG で書き出される", async ({ run }) => {
    const { file } = await saveReport(run)

    const html = await readFile(file, "utf8")
    const diagram = /<pre[^>]*class="mermaid-figure[ "][^>]*>[\s\S]*?<\/pre>/u.exec(html)?.[0] ?? ""
    expect(diagram).toContain("<svg")
    expect(html).not.toMatch(EXTERNAL_REFERENCE)
  })

  test("書き出した採否の札「採る」は明るい環境・印刷でも地に対して読め、暗い環境では画面と同じ色になる", async ({
    run,
    browser,
  }) => {
    const { room, file } = await saveReport(run)
    const screenInk = await room.page
      .locator(ADOPT_MARK)
      .first()
      .evaluate((element) => getComputedStyle(element).color)

    const views = await Promise.all(
      EXPORT_VIEWS.map(async (view) => ({ view, ...(await adoptMarkIn(browser, file, view)) })),
    )

    const lowContrast = views
      .filter(({ ratio }) => ratio < MIN_CONTRAST)
      .map(({ view, ratio }) => `${view.name} ${ratio.toFixed(2)}:1`)
    expect(lowContrast).toEqual([])
    expect(views.find(({ view }) => view.name === "暗い環境の画面")?.ink).toBe(screenInk)
  })
})

test.describe("複数のやり取りが並ぶ画面の書き出しと広げる", () => {
  const turnFoldRoom = {
    ...TURN_FOLD_ROOM,
    scenario: "report-export-turn-fold",
    viewport: "wide",
  } as const

  test("「HTML で保存」は押したやり取りのレポートだけを書き、知らせもそこに出る", async ({
    run,
  }) => {
    const room = await run.open(turnFoldRoom)
    const page = await reopenAllTurns(room)
    const turn = page.locator('[data-turn="8"]')
    await turn.getByRole("button", { name: "HTML で保存" }).click()

    const saved = page.getByRole("status").filter({ hasText: "✓ 保存した" })
    await saved.waitFor()
    await expect(saved).toHaveCount(1)
    await expect(turn.getByRole("status").filter({ hasText: "✓ 保存した" })).toHaveCount(1)

    const exported = join(room.home, TSUKUMO_HOME_PLACES.fakeReportExport)
    const files = await readdir(exported)
    expect(files).toHaveLength(1)
    // 本文の語の区切りには `<wbr>` が入る。
    const html = (await readFile(join(exported, files[0] ?? ""), "utf8")).replaceAll("<wbr>", "")
    expect(html).toContain("架空の9番目")
    expect(html).not.toContain("架空の10番目")
  })

  test("「広げる」は押したやり取りのレポートだけを板に出す", async ({ run }) => {
    const page = await reopenAllTurns(await run.open(turnFoldRoom))
    await page.locator('[data-turn="8"]').getByRole("button", { name: "広げる" }).click()

    const dialog = page.getByRole("dialog")
    await expect(dialog).toContainText("架空の9番目")
    await expect(dialog).not.toContainText("架空の10番目")
  })
})

/** 場面のレポートを「HTML で保存」で書き出し、書かれた1つのファイルの絶対パスと知らせの1行を返す。 */
async function saveReport(run: ScenarioRun): Promise<{
  readonly room: ScenarioRoom
  readonly file: string
  readonly notice: Locator
}> {
  const room = await run.open({
    scenario: "report-export",
    scene: "report-export",
    viewport: "wide",
    domRoots: ["main"],
    cwdFiles: [{ path: "report-image-fixture/after.png", content: fictionalPng(8, 4) }],
  })
  const exported = join(room.home, TSUKUMO_HOME_PLACES.fakeReportExport)

  await room.waitForEvent("turn-finished")
  await room.page.getByRole("button", { name: "HTML で保存" }).click()

  const notice = room.page.getByRole("status").filter({ hasText: "✓ 保存した" })
  await notice.waitFor()

  const files = await readdir(exported)
  expect(files).toHaveLength(1)
  const [fileName = ""] = files
  return { room, file: join(exported, fileName), notice }
}

type Rgba = { readonly r: number; readonly g: number; readonly b: number; readonly a: number }

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }

type PaintedColors = {
  readonly ink: string
  readonly front: Rgba
  /** 根から札までの地の色。下（根）から順。 */
  readonly grounds: readonly Rgba[]
}

/** 書き出した文書を `view` の環境で開き、最初の「採る」の札の字の色と、字と重なった地との対比を返す。 */
async function adoptMarkIn(
  browser: Browser,
  file: string,
  view: ExportView,
): Promise<{ readonly ink: string; readonly ratio: number }> {
  const context = await browser.newContext({
    viewport: VIEWPORTS.wide,
    colorScheme: view.colorScheme,
  })
  try {
    const page = await context.newPage()
    await page.emulateMedia({ media: view.media })
    await page.goto(pathToFileURL(file).href)
    const painted = await page.locator(ADOPT_MARK).first().evaluate(paintedColors)
    return { ink: painted.ink, ratio: contrastRatio(painted) }
  } finally {
    await context.close()
  }
}

/** ページの中で走る。色は canvas に塗って sRGB の 0〜255 と不透明度に直す（`scanReadability` と同じ読み方）。 */
function paintedColors(element: Element): PaintedColors {
  const canvas = document.createElement("canvas")
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (context === null) {
    throw new Error("canvas が使えない")
  }
  const parse = (color: string): Rgba => {
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = "#000"
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
    return { r, g, b, a: a / 255 }
  }
  const chain: Element[] = []
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    chain.push(node)
  }
  const ink = getComputedStyle(element).color
  return {
    ink,
    front: parse(ink),
    grounds: chain.toReversed().map((node) => parse(getComputedStyle(node).backgroundColor)),
  }
}

/** 白い紙に地を下から重ね、その上に字を重ねた WCAG 2 の相対輝度の比。 */
function contrastRatio({ front, grounds }: PaintedColors): number {
  const ground = grounds.reduce((below, layer) => over(layer, below), WHITE)
  const ink = luminance(over(front, ground))
  const back = luminance(ground)
  return (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05)
}

function luminance(color: Rgba): number {
  return relativeLuminance(color.r / 255, color.g / 255, color.b / 255)
}

function over(front: Rgba, back: Rgba): Rgba {
  return {
    r: front.r * front.a + back.r * (1 - front.a),
    g: front.g * front.a + back.g * (1 - front.a),
    b: front.b * front.a + back.b * (1 - front.a),
    a: 1,
  }
}
