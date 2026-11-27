// 地図のレイヤーの切り替えの見本を撮る。
// 疑似セッション（場面 map-mark）を、メインビューが会話で指された形に直して起こし、
// 実物の画面に layers.css と layers.js を差し込んで、候補ごとの画を /tmp/map-layers/out/ に書く。
// 使い方: pnpm run architecture-map && pnpm run build のあと、node docs/history/mockup/map-layers-2026-11-27/shoot.mjs

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { chromium } from "playwright-core"

import { launchFakeScene } from "../../../../scripts/capture/lib/fake-scene-launch.ts"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, "../../../..")
/** 右の列の地図のタブ（下端の使用量の帯は外す）。 */
const SIDEBAR = { x: 1089, y: 56, width: 295, height: 668 }
/** 広げた地図と、その右の地図のタブ。 */
const EXPANDED = { x: 284, y: 56, width: 1100, height: 668 }
/** 広げた地図の始めの倍率（モジュールの名前の字が 12px になる倍率）と、メインビューを横の中央に置く位置。 */
const VIEWPORT = { scale: 12 / 14, left: 560, top: 0 }
const LENSES = ["structure", "reason", "change", "sign"]
const BASE = { form: "segment", lens: "structure", overlays: [], grammar: "ink", purposeIn: "head", ask: "none", signs: "trial" }
const OVERLAYS = [
  ["none", []],
  ["reason", ["reason"]],
  ["change", ["change"]],
  ["sign", ["sign"]],
  ["all", ["reason", "change", "sign"]],
]

// 利用者のホームのキャラクターを写さないよう、空のホームで起こす（同梱の既定のキャラクターになる）。
fs.mkdirSync("/tmp/map-layers/home", { recursive: true })
fs.mkdirSync("/tmp/map-layers/session", { recursive: true })
fs.mkdirSync("/tmp/map-layers/out", { recursive: true })
const index = JSON.parse(fs.readFileSync(path.join(ROOT, "fixture/fake-session/index.json"), "utf8"))
const turn = JSON.parse(fs.readFileSync(path.join(ROOT, "fixture/fake-session/map-mark.json"), "utf8"))
for (const step of turn.steps) {
  if (step.event.kind === "report") step.event.closing.text = "見つけたよ。{{map: browser/main-view}} が受けてた。"
}
fs.writeFileSync("/tmp/map-layers/session/index.json", JSON.stringify({ ...index, turns: ["map-mark"] }))
fs.writeFileSync("/tmp/map-layers/session/map-mark.json", JSON.stringify(turn))

const scene = await launchFakeScene({
  cwd: ROOT,
  scene: "map-mark",
  home: "/tmp/map-layers/home",
  session: "/tmp/map-layers/session/index.json",
  extraEnv: {},
})
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  const data = { views: {}, index: [] }
  let viewUrl = ""
  page.on("response", async (response) => {
    const url = response.url()
    if (!url.includes("/rpc/architectureMap/")) return
    try {
      const body = await response.json()
      const ready = body.json
      if (ready?.kind !== "ready") return
      if (Array.isArray(ready.boxes)) {
        data.index = ready.boxes
        return
      }
      viewUrl = url
      const view = ready.view
      data.views[view.focus === undefined ? `level-${view.level}` : `focus-${view.focus.id}`] = ready
    } catch {
      // 読めない応答は図のデータに使わない
    }
  })
  await page.goto(scene.url)
  await page.waitForSelector('[data-testid="architecture-map-diagram"]', { timeout: 30_000 })
  await page.waitForTimeout(4000)
  // 画面がまだ引いていない図（全体の図と、大のモジュールの中）は、同じ口で引いて足す。
  for (const [key, selection] of [
    ["level-1", { kind: "level", level: 1 }],
    ["focus-browser", { kind: "focus", box: "browser" }],
    ["focus-server", { kind: "focus", box: "server" }],
    ["focus-shared", { kind: "focus", box: "shared" }],
  ]) {
    if (data.views[key] !== undefined || viewUrl === "") continue
    const fetched = await page.evaluate(
      async ([url, json]) => {
        const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ json }) })
        return (await response.json()).json
      },
      [viewUrl, selection],
    )
    if (fetched?.kind === "ready") data.views[key] = fetched
  }
  console.log("views:", Object.keys(data.views).join(", "), "| index:", data.index.length)
  // 画面の CSP が inline の script と style を止めるので、組み立てたスタイルシートと evaluate で入れる。
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }, fs.readFileSync(path.join(HERE, "layers.css"), "utf8"))
  await page.evaluate(fs.readFileSync(path.join(HERE, "layers.js"), "utf8"))

  const shoot = async (name, clip, config) => {
    const report = await page.evaluate(
      ([settings, payload]) => {
        if (settings === null) {
          window.mapLayers.clear()
          return undefined
        }
        return window.mapLayers.apply(settings, payload)
      },
      [config ?? null, data],
    )
    await page.mouse.move(10, 500)
    await page.waitForTimeout(250)
    if (config?.viewport !== undefined) {
      await page.evaluate((settings) => window.mapLayers.viewport(settings), config.viewport)
      await page.waitForTimeout(100)
    }
    await page.screenshot({ path: `/tmp/map-layers/out/${name}.png`, clip })
    if (report?.edges) console.log(name, "edges", report.edges)
  }
  /** 1つの場面で、候補ごとの画を撮る。extra は設定に足す値（広げた地図の倍率と位置）。 */
  const shootCandidates = async (scope, clip, extra, full) => {
    await shoot(`now-${scope}`, clip)
    for (const lens of LENSES) {
      await shoot(`a-${scope}-${lens}`, clip, { ...BASE, ...extra, lens })
      await shoot(`c-${scope}-${lens}`, clip, { ...BASE, ...extra, form: "panel", lens })
    }
    for (const lens of LENSES.slice(1)) await shoot(`a-${scope}-${lens}-hue`, clip, { ...BASE, ...extra, lens, grammar: "hue" })
    for (const [name, overlays] of OVERLAYS) await shoot(`b-${scope}-${name}`, clip, { ...BASE, ...extra, form: "overlay", overlays })
    if (!full) return
    // 目的の置き場のちがい。構造にだけ置く形（-ps）と、理由にだけ置く形（-pr）で、既定（頭に置く）と見え方の変わるレイヤーだけ撮る。
    for (const lens of LENSES.slice(1)) await shoot(`a-${scope}-${lens}-ps`, clip, { ...BASE, ...extra, lens, purposeIn: "structure" })
    await shoot(`a-${scope}-structure-pr`, clip, { ...BASE, ...extra, lens: "structure", purposeIn: "reason" })
    await shoot(`a-${scope}-structure-ask`, clip, { ...BASE, ...extra, lens: "structure", ask: "title" })
    await shoot(`a-${scope}-sign-ask`, clip, { ...BASE, ...extra, lens: "sign", ask: "title" })
    await shoot(`a-${scope}-sign-asksign`, clip, { ...BASE, ...extra, lens: "sign", ask: "sign" })
    await shoot(`a-${scope}-structure-nosign`, clip, { ...BASE, ...extra, lens: "structure", signs: "absent" })
  }
  const dialog = page.locator('[role="dialog"][aria-label="アーキテクチャの地図"]')

  // 場面1: メインビューが会話で指された（地図のタブはブラウザの中の図）
  await shootCandidates("main", SIDEBAR, {}, true)

  // 場面2: 同じ場面で広げた地図を開く
  await page.getByRole("button", { name: "広げる" }).click()
  await page.waitForTimeout(1500)
  await shootCandidates("expanded", EXPANDED, { viewport: VIEWPORT }, false)
  await page.evaluate(() => window.mapLayers.clear())
  await page.keyboard.press("Escape")
  await page.waitForTimeout(600)

  // 場面3: 何も選んでいない（全体の図）
  await page.locator('[class*="sidebar-tab-map"] [aria-label="地図の段"]').getByText("全体", { exact: true }).click()
  await page.waitForTimeout(1200)
  await shootCandidates("none", SIDEBAR, {}, false)

  // 場面4: 全体の図でブラウザを選んだ
  await page.evaluate(() => window.mapLayers.clear())
  await page.locator('[class*="panel-minimap"] [data-box="browser"]').click()
  await page.waitForTimeout(1200)
  await shootCandidates("browser", SIDEBAR, {}, false)

  // 場面5: 広げた地図で、サーバを選んだまま全体の図を見る（意図したつながりにラベルがあるのは、サーバから外部への3本だけ）。
  // 広げた地図は子のあるモジュールを押すと中へ潜るので、潜ってからパンくずで全体へ戻る。
  await page.evaluate(() => window.mapLayers.clear())
  await page.getByRole("button", { name: "広げる" }).click()
  await page.waitForTimeout(1500)
  await dialog.locator('g[data-box="server"]').click({ position: { x: 24, y: 24 } })
  await page.waitForTimeout(1200)
  await dialog.locator('[aria-label="地図の段"]').getByText("全体", { exact: true }).click()
  await page.waitForTimeout(1200)
  await shootCandidates("top", EXPANDED, {}, false)
} finally {
  await browser.close()
  scene.close()
}
