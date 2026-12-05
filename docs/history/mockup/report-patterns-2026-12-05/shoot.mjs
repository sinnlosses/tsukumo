// パターン別のレポートの見本を撮る。
// 題材（scenes.mjs）ごとに疑似セッションを起こし、今のコンポーネントだけで書いた形（now）と、
// 実物の紙面に主役のコンポーネントの見本（forms.css・forms.js）を差し込んだ形（plan）を /tmp/report-patterns/out/ に書く。
// 使い方: pnpm run build のあと、node docs/history/mockup/report-patterns-2026-12-05/shoot.mjs [題材のキー…]

import fs from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import { chromium } from "playwright-core"

import { launchFakeScene } from "../../../../scripts/capture/lib/fake-scene-launch.ts"
import { PATTERNS, SCREENS, screenHtml } from "./scenes.mjs"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, "../../../..")
const only = process.argv.slice(2)

fs.mkdirSync("/tmp/report-patterns/work/shots", { recursive: true })
fs.mkdirSync("/tmp/report-patterns/session", { recursive: true })
fs.mkdirSync("/tmp/report-patterns/home", { recursive: true })
fs.mkdirSync("/tmp/report-patterns/out", { recursive: true })

const index = JSON.parse(fs.readFileSync(path.join(ROOT, "fixture/fake-session/index.json"), "utf8"))
const css = fs.readFileSync(path.join(HERE, "forms.css"), "utf8")
const js = fs.readFileSync(path.join(HERE, "forms.js"), "utf8")
const FACE = '[class*="_main-step-face_"]'

const browser = await chromium.launch({ headless: true })
const measures = []
try {
  // 見本の中の画像に使う、架空のアプリの画面。
  const images = {}
  const screenPage = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 })
  for (const [name, spec] of Object.entries(SCREENS)) {
    await screenPage.setContent(screenHtml(spec))
    const buffer = await screenPage.screenshot({ path: `/tmp/report-patterns/work/shots/${name}.png` })
    images[name] = `data:image/png;base64,${buffer.toString("base64")}`
  }
  await screenPage.close()

  for (const pattern of PATTERNS) {
    if (only.length > 0 && !only.includes(pattern.key)) continue
    for (const variant of ["now", "plan"]) {
      const spec = pattern[variant]
      if (spec === undefined) continue
      const name = `pattern-${pattern.key}-${variant}`
      const toolUseId = `fake-${name}`
      const scene = {
        name,
        steps: [
          { afterMs: 0, event: { kind: "request", text: pattern.request, images: [] } },
          { afterMs: 600, event: { kind: "report", toolUseId, components: spec.components } },
          { afterMs: 650, event: { kind: "tool-finished", toolUseId, content: "ok", isError: false } },
          { afterMs: 900, event: { kind: "turn-finished", outcome: { kind: "completed" } } },
        ],
      }
      fs.writeFileSync(`/tmp/report-patterns/session/${name}.json`, JSON.stringify(scene))
      fs.writeFileSync(`/tmp/report-patterns/session/index-${name}.json`, JSON.stringify({ ...index, turns: [name] }))
      const launched = await launchFakeScene({
        cwd: "/tmp/report-patterns/work",
        scene: name,
        home: "/tmp/report-patterns/home",
        session: `/tmp/report-patterns/session/index-${name}.json`,
        extraEnv: {},
      })
      try {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })
        await page.goto(launched.url)
        try {
          await page.waitForSelector(`${FACE} [class*="_detail-block_"] > div`, { timeout: 12_000 })
        } catch {
          // 場面の components が検査を通らないと紙面が出ない。画面を残して次へ進む。
          await page.screenshot({ path: `/tmp/report-patterns/out/${pattern.key}-${variant}-failed.png` })
          measures.push(`${pattern.key}\t${variant}\tfailed`)
          console.log(`${pattern.key}\t${variant}\tfailed`)
          await page.close()
          continue
        }
        await page.waitForTimeout(2500)
        if (process.env.RP_OUTLINE === "1") {
          // 差し込む場所を決めるための、紙面の骨組み（class と大きさだけ。本文は頭の 16 字）。
          const outline = await page.evaluate((selector) => {
            const lines = []
            const walk = (el, depth) => {
              if (depth > 4) return
              const cls = (el.getAttribute("class") ?? "")
                .split(/\s+/)
                .filter((c) => c.startsWith("_") || c.startsWith("astryx-"))
                .map((c) => c.replace(/^_(.+)_[a-z0-9]{5}_\d+$/, "$1"))
                .join(".")
              const r = el.getBoundingClientRect()
              const text = el.children.length === 0 ? (el.textContent ?? "").trim().slice(0, 16) : ""
              lines.push(`${"  ".repeat(depth)}${el.tagName.toLowerCase()}${cls ? "." + cls : ""} ${Math.round(r.width)}x${Math.round(r.height)} ${text}`)
              for (const child of el.children) walk(child, depth + 1)
            }
            walk(document.querySelector(`${selector} [class*="_detail-block_"]`), 0)
            return lines
          }, FACE)
          fs.writeFileSync(`/tmp/report-patterns/out/${pattern.key}-${variant}-outline.txt`, outline.join("\n"))
        }
        let leadBottom = 0
        if (spec.inserts !== undefined) {
          await page.evaluate((sheet) => {
            const style = new CSSStyleSheet()
            style.replaceSync(sheet)
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
          }, css)
          await page.evaluate(js)
          leadBottom = await page.evaluate(([inserts, pictures]) => window.reportPatterns.apply(inserts, pictures), [spec.inserts, images])
          await page.waitForTimeout(400)
        }
        await page.mouse.move(5, 890)
        const first = await page.evaluate((selector) => {
          const face = document.querySelector(selector).getBoundingClientRect()
          const voice = document.querySelector('[class*="_layout-voice_"]')?.getBoundingClientRect()
          const block = document.querySelector(`${selector} [class*="_detail-block_"]`)
          const second = block.children[1]?.getBoundingClientRect()
          return {
            paper: Math.round(face.height),
            fold: Math.round((voice?.top ?? window.innerHeight) - face.top),
            second: second === undefined ? 0 : Math.round(second.bottom - face.top),
          }
        }, FACE)
        await page.screenshot({ path: `/tmp/report-patterns/out/${pattern.key}-${variant}-screen.png` })
        // 紙面の全体が入力欄側の吹き出しに隠れない高さまで、ビューポートを伸ばす（画像は後から読まれて紙面が伸びる）。
        let height = first.paper + 700
        let clip = { x: 0, y: 0, width: 0, height: 0 }
        for (let attempt = 0; attempt < 5; attempt += 1) {
          await page.setViewportSize({ width: 1400, height })
          await page.waitForTimeout(700)
          const box = await page.evaluate((selector) => {
            const rect = document.querySelector(selector).getBoundingClientRect()
            const voice = document.querySelector('[class*="_layout-voice_"]')?.getBoundingClientRect()
            return { x: rect.left, y: rect.top, width: rect.width, height: rect.height, limit: voice?.top ?? window.innerHeight }
          }, FACE)
          clip = { x: box.x, y: box.y, width: box.width, height: box.height }
          if (box.y >= 100 && box.y + box.height <= box.limit - 4) break
          height += Math.max(300, Math.ceil(box.y + box.height - box.limit) + 300)
        }
        await page.screenshot({ path: `/tmp/report-patterns/out/${pattern.key}-${variant}.png`, clip })
        // 差し込んだコンポーネントだけの画（一覧に並べる用）。
        const parts = await page.evaluate(() =>
          [...document.querySelectorAll(".rp-slot")].map((slot) => {
            const rect = slot.getBoundingClientRect()
            return { component: slot.dataset.component, y: rect.top, height: rect.height }
          }),
        )
        for (const part of parts) {
          await page.screenshot({
            path: `/tmp/report-patterns/out/part-${part.component}-${pattern.key}.png`,
            clip: { x: clip.x, y: part.y - 14, width: clip.width, height: part.height + 28 },
          })
        }
        const lead = leadBottom > 0 ? Math.round(leadBottom) : first.second
        measures.push(`${pattern.key}\t${variant}\tpaper=${Math.round(clip.height)}\tfold=${first.fold}\tlead=${lead}`)
        await page.close()
      } finally {
        launched.close()
      }
    }
  }
} finally {
  await browser.close()
}
fs.writeFileSync("/tmp/report-patterns/out/measures.tsv", `${measures.join("\n")}\n`)
console.log(measures.join("\n"))
