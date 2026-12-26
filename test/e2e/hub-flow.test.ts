import { type ChildProcess, spawn } from "node:child_process"
import { rmSync } from "node:fs"
import path from "node:path"
import process from "node:process"

import { test as base, expect, type Page } from "@playwright/test"
import { omitBy } from "remeda"

import { readHubLocation } from "../../scripts/hub/hub-location.ts"
import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import { writeBeadsConfig } from "../fixture/beads-repository.ts"
import { closeNetServer, listenOnEphemeralPort, portOf } from "../fixture/net-server.ts"
import { REPOSITORY_ROOT } from "./artifact.ts"
import { makeTempDirectory, stopTsukumo, type TempDirectory } from "./tsukumo-process.ts"

export const WATCHED_REGIONS = "every"

// 流れ: ハブ（`/room-grid`）を開くと格子に部屋2つのマスが並び、一覧で1つ選んで全面に広げて戻し、
//   選ばなかった部屋を行のメニューで止めると、読み直した並びから行とマスが消え、選んだ部屋は一覧のまま残る
// 場面: `report`。ハブの入口（`HUB_ENTRY` に 2 を渡す）を子プロセスで起こし（`TSUKUMO_DRIVER=fake`・ホストは none）、
//   ハブが起こした疑似の部屋2つを並べる。部屋の本文の先頭への送りが、ハブの舞台とマスの器を動かさないことも確かめる。
//   期待値は撮らず DOM で判定する
// 残す理由: 流れ（ADR 0163 論点 6）。往復（ハブのサーバが子を止めて部屋を拾い直す）

const HUB_ENTRY = path.join(REPOSITORY_ROOT, "scripts", "hub", "open-room-grid.ts")
const ROOM_COUNT = 2
/** ハブが子を起こし終えて URL を出すまで待つ上限（ミリ秒）。 */
const HUB_READY_TIMEOUT_MS = 30_000

type HubFixtures = {
  /** 部屋2つを起こし終えたハブのページ。 */
  readonly hubPage: Page
}

const test = base.extend<HubFixtures>({
  hubPage: async ({ browser }, use) => {
    const places = {
      home: makeTempDirectory("tsukumo-e2e-hub-home-"),
      userHome: makeTempDirectory("tsukumo-e2e-hub-user-home-"),
      cwd: makeTempDirectory("tsukumo-e2e-hub-cwd-"),
    }
    try {
      writeBeadsConfig(places.userHome.real)
      const hub = await startHub(places)
      try {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          deviceScaleFactor: 1,
          locale: "ja-JP",
          reducedMotion: "reduce",
        })
        try {
          const page = await context.newPage()
          await page.goto(readHubUrl(places.home), { waitUntil: "domcontentloaded" })
          await use(page)
        } finally {
          await context.close()
        }
      } finally {
        await stopTsukumo(hub)
      }
    } finally {
      for (const place of Object.values(places)) {
        rmSync(place.real, { recursive: true, force: true })
      }
    }
  },
})

test.describe("ハブのページ", () => {
  test("格子に並んだ部屋を一覧で選んで全面に広げ、もう一方を止めると、読み直した並びに選んだ部屋だけが残る", async ({
    hubPage: page,
  }) => {
    const main = page.getByRole("main")
    const sidebar = page.getByRole("complementary", { name: "部屋" })
    const frames = page.locator("iframe")

    await expect(frames).toHaveCount(ROOM_COUNT)
    await expect(main).toHaveAttribute("data-view", "grid")
    for (const frame of await frames.all()) {
      await expect(
        frame.contentFrame().getByRole("heading", { name: "疑似セッションのレポート" }),
      ).toBeVisible()
    }
    // 舞台とマスの器を含む iframe の祖先は、どれも送られていない。
    expect(
      await frames.evaluateAll((elements) =>
        elements.flatMap((element) => {
          const scrolled: number[] = []
          for (let node = element.parentElement; node !== null; node = node.parentElement) {
            if (node.scrollTop !== 0) {
              scrolled.push(node.scrollTop)
            }
          }
          return scrolled
        }),
      ),
    ).toEqual([])
    const [kept, stopped] = await frames.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("title") ?? ""),
    )
    if (kept === undefined || stopped === undefined) {
      throw new Error("部屋のマスの名前を読めない")
    }
    const keptCell = page.getByRole("region", { name: kept, exact: true })
    const keptRow = sidebar
      .locator("button[aria-pressed]")
      .and(sidebar.getByRole("button", { name: kept }))

    await sidebar.getByRole("radio", { name: "一覧" }).click()
    await keptRow.click()

    await expect(main).toHaveAttribute("data-view", "list")
    await expect(keptRow).toHaveAttribute("aria-pressed", "true")
    await expect(keptCell).toHaveAttribute("data-shown", "list")

    await keptCell.getByRole("button", { name: "全面に広げる" }).click()

    await expect(main).toHaveAttribute("data-view", "full")
    await expect(sidebar).toBeHidden()

    await keptCell.getByRole("button", { name: "一覧に戻る" }).click()
    await sidebar.getByRole("button", { name: `${stopped}の操作` }).click()
    await page.getByRole("menuitem", { name: "部屋を止める…" }).click()

    await expect(frames).toHaveCount(1)
    await expect(sidebar.getByRole("button", { name: `${stopped}の操作` })).toHaveCount(0)
    await expect(main).toHaveAttribute("data-view", "list")
    await expect(keptRow).toHaveAttribute("aria-pressed", "true")
    await expect(keptCell).toHaveAttribute("data-shown", "list")
  })
})

/**
 * ハブを子プロセスで起こし、部屋を起こし終えて URL を端末に出すまで待つ。
 * 子の部屋のポートは、利用者の部屋が使う既定の帯を避けて空きポートを起点に探させる。
 */
async function startHub(places: {
  readonly home: TempDirectory
  readonly userHome: TempDirectory
  readonly cwd: TempDirectory
}): Promise<ChildProcess> {
  const holder = await listenOnEphemeralPort()
  const portBase = portOf(holder)
  await closeNetServer(holder)
  const hub = spawn(process.execPath, [HUB_ENTRY, String(ROOM_COUNT)], {
    cwd: places.cwd.real,
    env: {
      ...omitBy(process.env, (_value, name) => name.startsWith("TSUKUMO_")),
      TSUKUMO_HOST: "none",
      TSUKUMO_DRIVER: "fake",
      TSUKUMO_FAKE_SCENE: "report",
      TSUKUMO_VIEW_PORT_FALLBACK_BASE: String(portBase),
      TSUKUMO_HOME: places.home.real,
      HOME: places.userHome.real,
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  })
  await new Promise<void>((resolve, reject) => {
    let output = ""
    const timer = setTimeout(() => {
      reject(new Error(`ハブが URL を出さない（${String(HUB_READY_TIMEOUT_MS)}ms）\n${output}`))
    }, HUB_READY_TIMEOUT_MS)
    const read = (chunk: Buffer): void => {
      output += chunk.toString("utf8")
      if (output.includes("格子の URL: ")) {
        clearTimeout(timer)
        resolve()
      }
    }
    hub.stdout?.on("data", read)
    hub.stderr?.on("data", read)
    hub.once("exit", (code) => {
      clearTimeout(timer)
      reject(new Error(`ハブが終わった（コード ${String(code)}）\n${output}`))
    })
  })
  return hub
}

function readHubUrl(home: TempDirectory): string {
  const read = readHubLocation(path.join(home.real, TSUKUMO_HOME_PLACES.hubLocation))
  if (read.kind !== "present") {
    throw new Error(`ハブの所在を読めない（${read.kind}）`)
  }
  return read.location.url
}
