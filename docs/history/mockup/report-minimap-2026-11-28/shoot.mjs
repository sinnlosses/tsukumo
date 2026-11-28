// レポートのミニマップで、変えた中のモジュールを示す形の見本を撮る。
// 疑似セッション（場面 report-map-changed）の変えたファイルと地図を、このリポジトリの実際のコミットの値に差し替えて起こし、
// 実物のレポートのミニマップの所に minimap.css と minimap.js で候補を差し込んで、候補ごとの画を /tmp/report-minimap/out/ に書く。
// 使い方: pnpm run build のあと、node docs/history/mockup/report-minimap-2026-11-28/shoot.mjs

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { chromium } from "playwright-core"

import { launchFakeScene } from "../../../../scripts/capture/lib/fake-scene-launch.ts"
import { readArchitectureMapFile } from "../../../../src/server/architecture-map/adapter/architecture-map-file.ts"
import { readReportMap } from "../../../../src/server/architecture-map/adapter/architecture-map-report.ts"
import { mapViewOf } from "../../../../src/server/architecture-map/core/map-view.ts"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, "../../../..")
const OUT = "/tmp/report-minimap/out"
/** 変更が大のモジュール1つ（ブラウザ）に集まるコミットと、大3つ・中14にまたがるコミット。 */
const COMMITS = [
  ["focus", "7937a8d9f"],
  ["spread", "44f65fe03"],
]
const FORMS = ["a", "b", "c"]

fs.mkdirSync("/tmp/report-minimap/home", { recursive: true })
fs.mkdirSync("/tmp/report-minimap/session", { recursive: true })
fs.mkdirSync(OUT, { recursive: true })

const read = await readArchitectureMapFile(ROOT)
if (read.kind !== "map") throw new Error("地図のファイルが読めない")

/** コミット1つの変えたファイル（地図の外も含む）と、行数の合計。 */
function commitChange(sha) {
  const status = execFileSync("git", ["-C", ROOT, "show", "--name-status", "--format=", sha], { encoding: "utf8" })
  const changed = status.trim().split("\n").map((line) => {
    const [mark, ...rest] = line.split("\t")
    const change = mark.startsWith("A") ? "added" : mark.startsWith("D") ? "deleted" : "modified"
    return { path: rest.at(-1), change }
  })
  const numstat = execFileSync("git", ["-C", ROOT, "show", "--numstat", "--format=", sha], { encoding: "utf8" })
  let added = 0
  let removed = 0
  for (const line of numstat.trim().split("\n")) {
    const [a, r] = line.split("\t")
    added += Number(a) || 0
    removed += Number(r) || 0
  }
  return { changed, added, removed }
}

const index = JSON.parse(fs.readFileSync(path.join(ROOT, "fixture/fake-session/index.json"), "utf8"))
const base = JSON.parse(fs.readFileSync(path.join(ROOT, "fixture/fake-session/report-map-changed.json"), "utf8"))

const browser = await chromium.launch({ headless: true })
const widths = []
try {
  for (const [scene, sha] of COMMITS) {
    const { changed, added, removed } = commitChange(sha)
    const mapped = await readReportMap(ROOT, changed, { kind: "unknown" })
    if (mapped.kind !== "mapped") throw new Error("レポートの地図が作れない")
    const map = mapped.map
    // 変えた大のモジュールの中の図（中の段）。候補が中のモジュールの表示名と並びを読む。
    const focusViews = {}
    for (const id of new Set(map.files.map((file) => file.boxes[0]))) {
      const outcome = mapViewOf(read.map, { kind: "focus", box: id })
      if (outcome.kind === "ready") focusViews[id] = outcome.view
    }
    const turn = structuredClone(base)
    for (const step of turn.steps) {
      const event = step.event
      if (event.kind === "request") event.text = `/next-task（見本の依頼。変えたファイルはコミット ${sha} の実物）`
      if (event.kind === "report") {
        event.conclusion = `コミット ${sha} の変えたファイルを、今の地図に当てた見本です。`
        // 箱のバッジに触れると、地図のタブがその箱の親の図（中の段・縮めた形）に替わる。B の潜った図はそれを写して使う
        const marks = Object.keys(focusViews).map((id) => `{{map: ${map.files.find((file) => file.boxes[0] === id && file.boxes[1] !== undefined).boxes[1]}}}`)
        event.sections[0].blocks[0].text = `潜った図を写すための印: ${marks.join(" ")}`
      }
      if (event.kind === "report-change-summary") Object.assign(event, { changed, files: changed.length, added, removed, mixed: false })
      if (event.kind === "report-map") event.map = map
    }
    const name = `report-map-${scene}`
    fs.writeFileSync(`/tmp/report-minimap/session/${name}.json`, JSON.stringify({ ...turn, name }))
    fs.writeFileSync(`/tmp/report-minimap/session/index-${scene}.json`, JSON.stringify({ ...index, turns: [name] }))
    console.log(scene, sha, "files", changed.length, "mapped", map.files.length, "large", Object.keys(focusViews).join(","))

    const launched = await launchFakeScene({
      cwd: ROOT,
      scene: name,
      home: "/tmp/report-minimap/home",
      session: `/tmp/report-minimap/session/index-${scene}.json`,
      extraEnv: {},
    })
    try {
      const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
      await page.goto(launched.url)
      await page.waitForSelector('[data-testid="architecture-map-diagram"][aria-label="地図の図"]', { timeout: 30_000 })
      await page.waitForTimeout(3000)
      const sheet = fs.readFileSync(path.join(HERE, "minimap.css"), "utf8")
      await page.evaluate((css) => {
        const style = new CSSStyleSheet()
        style.replaceSync(css)
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
      }, sheet)
      await page.evaluate(fs.readFileSync(path.join(HERE, "minimap.js"), "utf8"))
      // 大のモジュールごとに、バッジにフォーカスして地図のタブの図（その大の中の段）を写す
      const dives = {}
      const largeIds = Object.keys(focusViews)
      const badges = page.locator('button[class^="_mark_"]')
      for (const [order, id] of largeIds.entries()) {
        await badges.nth(order).focus()
        await page.waitForTimeout(900)
        dives[id] = await page.evaluate(() => document.querySelector('[class*="_panel-minimap_"] svg').outerHTML)
      }
      await page.evaluate(() => document.activeElement?.blur())
      await page.waitForTimeout(300)
      // 潜った図を縦に重ねると 900px を超えるので、撮るあいだだけ縦を伸ばす（横幅 1400 はそのままで、レポートの幅は変わらない）
      await page.setViewportSize({ width: 1400, height: 2000 })
      await page.waitForTimeout(500)
      const data = { map, changed, focusViews, dives }

      /** 1枚撮る。config が無ければ今の画面。撮る範囲はレポートの変えたファイルの節（ミニマップと畳んだ一覧）。 */
      const shoot = async (file, config) => {
        const box = await page.evaluate(([settings, payload]) => window.reportMinimap.apply(settings, payload), [config ?? null, data])
        await page.mouse.move(5, 890)
        await page.waitForTimeout(200)
        const clip = await page.evaluate(() => window.reportMinimap.clip())
        await page.screenshot({ path: `${OUT}/${file}.png`, clip })
        widths.push(`${file}\tfold=${box.fold}\tcontent=${box.content}\tscroll=${box.scroll}\tminFont=${box.minFont}\timage=${clip.width}x${clip.height}`)
      }
      await shoot(`now-${scene}`)
      for (const form of FORMS) {
        await shoot(`${form}-${scene}`, { form, many: "all", ask: "none" })
        if (scene === "spread") await shoot(`${form}-${scene}-top`, { form, many: "top", ask: "none" })
        if (scene === "focus") {
          await shoot(`${form}-${scene}-pick`, { form, many: "all", ask: "none", pick: true })
          await shoot(`${form}-${scene}-ask-pick`, { form, many: "all", ask: "pick", pick: true })
          await shoot(`${form}-${scene}-ask-foot`, { form, many: "all", ask: "foot" })
        }
        // C を図の横に置いた形（図が縮む根拠の画）
        if (form === "c") await shoot(`c-${scene}-side`, { form, many: "all", ask: "none", side: true })
      }
      await page.close()
    } finally {
      launched.close()
    }
  }
} finally {
  await browser.close()
}
fs.writeFileSync("/tmp/report-minimap/widths.tsv", `${widths.join("\n")}\n`)
console.log(widths.join("\n"))
