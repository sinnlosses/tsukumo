// 白紙の日への誘導と、日記にひとこと返す往復の見本を撮る。
// 疑似セッションで tsukumo を起こし、成果の手続き（achievement.day・achievement.calendar）の応答を fixture.mjs の架空の日記に差し替え、
// 今の画面を撮ったあと、mock.css と mock.js で候補の形を実物の画面に差し込んで、候補ごとの画をこのディレクトリに書く。
// 使い方: pnpm run build のあと、node docs/history/mockup/diary-nudge-reply-2026-11-29/shoot.mjs [now|nudge|reply|all]

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { chromium } from "playwright-core"

import { launchFakeScene } from "../../../../scripts/capture/lib/fake-scene-launch.ts"
import {
  BLANK_PAST,
  BLANK_TODAY,
  REPLIED_DATE,
  REPLY_TEXT,
  REPLY_WRITTEN_AT,
  TOUCHED_DATE,
  UNREPLIED_DATE,
  calendarResponse,
  dayResponse,
} from "./fixture.mjs"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, "../../../..")
const OUT = "/Users/sinnlos/orca/workspaces/tsukumo/tsukumo-2/docs/history/mockup/diary-nudge-reply-2026-11-29/shot"
const MODE = process.argv[2] ?? "all"

fs.mkdirSync("/tmp/diary-nudge-reply/home", { recursive: true })
fs.mkdirSync(OUT, { recursive: true })

const DIARY_SECTION = 'section[aria-label="この日の日記"]'
const CALENDAR = 'section[aria-label="灯りの暦"]'
const OPEN_BOOK = '[class*="achievement-diary-open-book_"]'
const SPREAD = '[class*="diary-book-spread_"]'
const BOOK_FRAME = `xpath=//*[contains(@class,"diary-book-spread_")]/..`

/** 誘導の候補（論点 1〜3）と、往復の候補（論点 4〜8）。 */
const NUDGES = ["n1", "n2", "n3"]
const REPLIES = ["r1", "r2", "r1now"]

const launched = await launchFakeScene({ cwd: ROOT, scene: "report", home: "/tmp/diary-nudge-reply/home", extraEnv: {} })
const browser = await chromium.launch({ headless: true })
const sizes = []
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
  await context.route("**/rpc/achievement/day**", async (route) => {
    const request = `${decodeURIComponent(route.request().url())} ${route.request().postData() ?? ""}`
    const date = /\d{4}-\d{2}-\d{2}/.exec(request)?.[0] ?? BLANK_TODAY
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ json: dayResponse(date) }) })
  })
  // 白紙のページは、日記帳の頁送りが日記のある日だけを渡るので、撮るときだけ白紙の日を頁送りの並びに足す。
  let bookIncludesBlank = false
  await context.route("**/rpc/achievement/calendar**", async (route) => {
    const calendar = calendarResponse()
    const body = bookIncludesBlank ? { ...calendar, diaryDates: [...calendar.diaryDates, BLANK_PAST] } : calendar
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ json: body }) })
  })
  const page = await context.newPage()

  const css = fs.readFileSync(path.join(HERE, "mock.css"), "utf8")
  const js = fs.readFileSync(path.join(HERE, "mock.js"), "utf8")
  const data = {
    calendar: calendarResponse(),
    today: BLANK_TODAY,
    repliedDate: REPLIED_DATE,
    touchedDate: TOUCHED_DATE,
    reply: { text: REPLY_TEXT, writtenAt: REPLY_WRITTEN_AT },
    tasks: { [BLANK_TODAY]: dayResponse(BLANK_TODAY).doneTasks, [BLANK_PAST]: dayResponse(BLANK_PAST).doneTasks },
  }

  const openDay = async (date, width) => {
    await page.setViewportSize({ width, height: width < 760 ? 844 : 900 })
    await page.goto(`${launched.url.split("#")[0]}#achievement?date=${date}`)
    await page.reload()
    await page.waitForSelector(DIARY_SECTION, { timeout: 30_000 })
    await page.waitForTimeout(1200)
  }
  const inject = async (config) => {
    if (config === undefined) return
    await page.evaluate((sheet) => {
      const style = new CSSStyleSheet()
      style.replaceSync(sheet)
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
    }, css)
    await page.evaluate(js)
    await page.evaluate(([settings, payload]) => window.diaryMock.apply(settings, payload), [config, data])
    await page.waitForTimeout(300)
  }
  const record = async (file, width, height) => {
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    sizes.push(`${file}\t${width}x${height}\thscroll=${scroll}`)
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
    await record(file, Math.round(clip.width), Math.round(clip.height))
  }
  const shootSelector = async (file, selector) => {
    await page.mouse.move(2, 2)
    const element = page.locator(selector).first()
    await element.screenshot({ path: `${OUT}/${file}.png` })
    const box = await element.boundingBox()
    await record(file, Math.round(box.width), Math.round(box.height))
  }
  const shootViewport = async (file) => {
    await page.mouse.move(2, 2)
    await page.screenshot({ path: `${OUT}/${file}.png` })
    await record(file, "viewport", "")
  }
  const openBook = async () => {
    await page.click(OPEN_BOOK)
    await page.waitForSelector(SPREAD, { timeout: 15_000 })
    await page.waitForTimeout(800)
  }
  /** 日記の無い日は「日記帳で読む」が押せないので、次の日の日記から見開きを開き、頁送りで白紙の日へ移る。 */
  const openBlankBook = async () => {
    bookIncludesBlank = true
    await openDay(REPLIED_DATE, page.viewportSize().width)
    await openBook()
    await page.click('button:has-text("‹ 11月26日")')
    await page.waitForSelector('[class*="diary-book-blank-body_"]', { timeout: 15_000 })
    await page.waitForTimeout(800)
    bookIncludesBlank = false
  }
  const at = (config, date) => (config === undefined ? undefined : { ...config, date })

  /** 誘導の場面（日記の無い今日・過去の日・暦・白紙のページ・狭い幅）。 */
  const shootNudge = async (prefix, config) => {
    await openDay(BLANK_TODAY, 1400)
    await inject(at(config, BLANK_TODAY))
    await shootSection(`${prefix}-section-blank-today`)
    await shootSelector(`${prefix}-calendar`, CALENDAR)
    await openDay(BLANK_PAST, 1400)
    await inject(at(config, BLANK_PAST))
    await shootSection(`${prefix}-section-blank-past`)
    await openBlankBook()
    await inject(at(config, BLANK_PAST))
    await shootSelector(`${prefix}-spread-blank`, BOOK_FRAME)
    await openDay(BLANK_TODAY, 390)
    await inject(at(config, BLANK_TODAY))
    await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "start" }), DIARY_SECTION)
    await shootViewport(`${prefix}-narrow-blank-today`)
    await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "start" }), CALENDAR)
    await shootViewport(`${prefix}-narrow-calendar`)
  }

  /** 往復の場面（返した日・返していない日・書いている途中・見開き3つ・狭い幅）。 */
  const shootReply = async (prefix, config) => {
    await openDay(REPLIED_DATE, 1400)
    await inject(at(config, REPLIED_DATE))
    await shootSection(`${prefix}-section-replied`)
    await openDay(UNREPLIED_DATE, 1400)
    await inject(at(config, UNREPLIED_DATE))
    await shootSection(`${prefix}-section-unreplied`)
    if (config !== undefined) {
      await inject({ ...config, date: UNREPLIED_DATE, composing: true })
      await shootSection(`${prefix}-section-composing`)
    }
    await openDay(TOUCHED_DATE, 1400)
    await inject(at(config, TOUCHED_DATE))
    await shootSection(`${prefix}-section-touched`)
    await openBook()
    await inject(at(config, TOUCHED_DATE))
    await shootSelector(`${prefix}-spread-touched`, BOOK_FRAME)
    await openDay(REPLIED_DATE, 1400)
    await openBook()
    await inject(at(config, REPLIED_DATE))
    await shootSelector(`${prefix}-spread-replied`, BOOK_FRAME)
    await openDay(UNREPLIED_DATE, 1400)
    await openBook()
    await inject(at(config, UNREPLIED_DATE))
    if (config !== undefined) await inject({ ...config, date: UNREPLIED_DATE, composing: true })
    await shootSelector(`${prefix}-spread-unreplied`, BOOK_FRAME)
    await openDay(REPLIED_DATE, 390)
    await inject(at(config, REPLIED_DATE))
    await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "start" }), DIARY_SECTION)
    await shootViewport(`${prefix}-narrow-section-replied`)
    await openBook()
    await inject(at(config, REPLIED_DATE))
    await page.evaluate(() => {
      const reply = document.querySelector(".dm-book-reply-left")
      if (reply !== null) reply.scrollIntoView({ block: "end" })
      else document.querySelector('[class*="diary-book-right_"]')?.scrollIntoView({ block: "start" })
    })
    await shootViewport(`${prefix}-narrow-spread-replied`)
  }

  if (MODE === "now" || MODE === "all") {
    await openDay(TOUCHED_DATE, 1400)
    await page.screenshot({ path: `${OUT}/now-page.png`, fullPage: true })
    await shootNudge("now", undefined)
    await shootReply("now", undefined)
  }
  if (MODE === "nudge" || MODE === "all") for (const form of NUDGES) await shootNudge(form, { form })
  if (MODE === "reply" || MODE === "all") for (const form of REPLIES) await shootReply(form, { form })
} finally {
  await browser.close()
  launched.close()
}
fs.writeFileSync("/tmp/diary-nudge-reply/sizes.tsv", `${sizes.join("\n")}\n`)
console.log(sizes.join("\n"))
