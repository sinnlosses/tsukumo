// 「この日の名前」「できるようになったこと」の置き場の見本を撮る。
// 疑似セッションで tsukumo を起こし、成果の手続き（achievement.day・achievement.calendar）の応答を fixture.mjs の架空の日記に差し替え、
// 今の画面を撮ったあと、mock.css と mock.js で候補の形を実物の画面に差し込んで、候補ごとの画をこのディレクトリに書く。
// 使い方: pnpm run build のあと、node docs/history/mockup/diary-day-fields-2026-11-28/shoot.mjs [now|candidates|all]

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { chromium } from "playwright-core"

import { launchFakeScene } from "../../../../scripts/capture/lib/fake-scene-launch.ts"
import { BLANK_DATE, DAY_FIELDS, FIELDED_DATE, PLAIN_DATE, TOC_DAYS, calendarResponse, dayResponse } from "./fixture.mjs"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, "../../../..")
const OUT = "/Users/sinnlos/orca/workspaces/tsukumo/tsukumo-task/docs/history/mockup/diary-day-fields-2026-11-28/shot"
const MODE = process.argv[2] ?? "all"

fs.mkdirSync("/tmp/diary-day-fields/home", { recursive: true })
fs.mkdirSync(OUT, { recursive: true })

const DIARY_SECTION = 'section[aria-label="この日の日記"]'
const OPEN_BOOK = '[class*="achievement-diary-open-book_"]'
const SPREAD = '[class*="diary-book-spread_"]'
const TOC = '[class*="diary-book-toc-frame_"]'

/** 候補の名前と、差し込む形の設定。論点ごとの出し分けは shots の側で組む。 */
const CANDIDATES = ["a", "b", "c"]

const launched = await launchFakeScene({ cwd: ROOT, scene: "report",home: "/tmp/diary-day-fields/home", extraEnv: {} })
const browser = await chromium.launch({ headless: true })
const sizes = []
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
  await context.route("**/rpc/achievement/day**", async (route) => {
    const request = `${decodeURIComponent(route.request().url())} ${route.request().postData() ?? ""}`
    const date = /\d{4}-\d{2}-\d{2}/.exec(request)?.[0] ?? FIELDED_DATE
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ json: dayResponse(date) }) })
  })
  await context.route("**/rpc/achievement/calendar**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ json: calendarResponse() }) })
  })
  const page = await context.newPage()

  const css = fs.readFileSync(path.join(HERE, "mock.css"), "utf8")
  const js = fs.readFileSync(path.join(HERE, "mock.js"), "utf8")
  const data = { fields: DAY_FIELDS, toc: TOC_DAYS, fieldedDate: FIELDED_DATE }

  /** 見る日を開き直す。候補の差し込みは開き直すたびに消えるので、form があれば差し込む。 */
  const openDay = async (date, width) => {
    await page.setViewportSize({ width, height: width < 760 ? 844 : 900 })
    await page.goto(`${launched.url.split("#")[0]}#achievement?date=${date}`)
    await page.reload()
    await page.waitForSelector(DIARY_SECTION, { timeout: 30_000 })
    await page.waitForTimeout(1200)
  }
  const inject = async (config) => {
    await page.evaluate((sheet) => {
      const style = new CSSStyleSheet()
      style.replaceSync(sheet)
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
    }, css)
    await page.evaluate(js)
    await page.evaluate(([settings, payload]) => window.diaryMock.apply(settings, payload), [config, data])
    await page.waitForTimeout(300)
  }
  /** 日記の区画と、その下のしおりの区画まで（区画の親の範囲）を撮る。 */
  const shootSection = async (file) => {
    await page.mouse.move(2, 2)
    const clip = await page.evaluate((selector) => {
      const section = document.querySelector(selector)
      const bookmark = document.querySelector('section[aria-label="この日のいちばん"]')
      const last = bookmark !== null && bookmark.getBoundingClientRect().bottom > section.getBoundingClientRect().bottom ? bookmark : section
      const top = section.getBoundingClientRect().top + window.scrollY
      const bottom = last.getBoundingClientRect().bottom + window.scrollY
      const left = Math.min(section.getBoundingClientRect().left, last.getBoundingClientRect().left)
      const right = Math.max(section.getBoundingClientRect().right, last.getBoundingClientRect().right)
      return { x: Math.max(0, left - 12), y: Math.max(0, top - 12), width: right - left + 24, height: bottom - top + 24 }
    }, DIARY_SECTION)
    await page.screenshot({ path: `${OUT}/${file}.png`, clip, fullPage: true })
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    sizes.push(`${file}\t${Math.round(clip.width)}x${Math.round(clip.height)}\thscroll=${scroll}`)
  }
  const openBook = async () => {
    await page.click(OPEN_BOOK)
    await page.waitForSelector(SPREAD, { timeout: 15_000 })
    await page.waitForTimeout(800)
  }
  const shootSelector = async (file, selector) => {
    await page.mouse.move(2, 2)
    const element = page.locator(selector).first()
    await element.screenshot({ path: `${OUT}/${file}.png` })
    const box = await element.boundingBox()
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    sizes.push(`${file}\t${Math.round(box.width)}x${Math.round(box.height)}\thscroll=${scroll}`)
  }
  const shootViewport = async (file) => {
    await page.mouse.move(2, 2)
    await page.screenshot({ path: `${OUT}/${file}.png` })
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    sizes.push(`${file}\tviewport\thscroll=${scroll}`)
  }
  /** 見開きの親（頭の行と左右のページ）を撮る。 */
  const BOOK_FRAME = `xpath=//*[contains(@class,"diary-book-spread_")]/..`

  /** 1つの形（form）で5つの場面を撮る。config が undefined なら今の画面。 */
  const shootForm = async (prefix, config) => {
    const apply = (date) => (config === undefined ? Promise.resolve() : inject({ ...config, date }))
    await openDay(FIELDED_DATE, 1400)
    await apply(FIELDED_DATE)
    await shootSection(`${prefix}-section`)
    await page.screenshot({ path: `${OUT}/${prefix}-page.png`, fullPage: true })
    await openDay(PLAIN_DATE, 1400)
    await apply(PLAIN_DATE)
    await shootSection(`${prefix}-section-plain`)
    await openDay(BLANK_DATE, 1400)
    await apply(BLANK_DATE)
    await shootSection(`${prefix}-section-blank`)
    await openDay(FIELDED_DATE, 1400)
    await openBook()
    await apply(FIELDED_DATE)
    await shootSelector(`${prefix}-spread`, BOOK_FRAME)
    await page.click('button:not(.dm-ability):has-text("目次")')
    await page.waitForSelector(TOC, { timeout: 10_000 })
    await apply(FIELDED_DATE)
    await shootSelector(`${prefix}-toc`, TOC)
    await openDay(PLAIN_DATE, 1400)
    await openBook()
    await apply(PLAIN_DATE)
    await shootSelector(`${prefix}-spread-plain`, BOOK_FRAME)
    await openDay(FIELDED_DATE, 390)
    await apply(FIELDED_DATE)
    await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "start" }), DIARY_SECTION)
    await shootViewport(`${prefix}-narrow-section`)
    await openBook()
    await apply(FIELDED_DATE)
    await shootViewport(`${prefix}-narrow-spread`)
  }

  if (MODE === "now" || MODE === "all") await shootForm("now", undefined)
  if (MODE === "candidates" || MODE === "all") {
    for (const form of CANDIDATES) await shootForm(form, { form })
  }
  if (MODE === "paragraph" || MODE === "all") {
    for (const paragraph of ["joined", "split"]) {
      await openDay(FIELDED_DATE, 1400)
      await inject({ paragraph, date: FIELDED_DATE })
      await shootSection(`paragraph-${paragraph}-section`)
      await openBook()
      await inject({ paragraph, date: FIELDED_DATE })
      await shootSelector(`paragraph-${paragraph}-spread`, BOOK_FRAME)
    }
  }
} finally {
  await browser.close()
  launched.close()
}
// 案ごとの代表の画（選んだあとの形が1枚で分かる）: 上段に成果の画面の区画と目次、下段に見開き。
if (MODE === "candidates" || MODE === "all" || MODE === "overview") {
  for (const form of CANDIDATES) {
    execFileSync("magick", [
      "-background", "#16141b",
      "(", `${OUT}/${form}-section.png`, `${OUT}/${form}-toc.png`, "-gravity", "north", "+append", ")",
      `${OUT}/${form}-spread.png`,
      "-gravity", "center", "-append",
      `${OUT}/${form}-overview.png`,
    ])
  }
}
// 論点 5 の比較の画: 左が今のまま（空行を空白1つに潰す）、右が空行を段落にする形。上段が成果の画面、下段が見開き。
if (MODE === "paragraph" || MODE === "all" || MODE === "overview") {
  execFileSync("magick", [
    "-background", "#16141b",
    "(", `${OUT}/paragraph-joined-section.png`, `${OUT}/paragraph-split-section.png`, "-gravity", "north", "+append", ")",
    "(", `${OUT}/paragraph-joined-spread.png`, `${OUT}/paragraph-split-spread.png`, "-gravity", "north", "+append", ")",
    "-gravity", "center", "-append",
    `${OUT}/paragraph-compare.png`,
  ])
}
fs.writeFileSync("/tmp/diary-day-fields/sizes.tsv", `${sizes.join("\n")}\n`)
console.log(sizes.join("\n"))
