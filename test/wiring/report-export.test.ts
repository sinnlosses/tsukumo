import { existsSync } from "node:fs"
import { mkdir, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { createReportImageShelf } from "../../src/server/report/core/image/report-image-shelf.ts"
import { INITIAL_SESSION_STATE } from "../../src/shared/session/session-state.ts"
import { wireReportExport } from "../../src/wiring/report-export.ts"
import type { WiringDriver } from "../../src/wiring/wiring-context.ts"
import { bundledFakeSession } from "../fixture/bundled-fake-session.ts"
import { useTempDir } from "../fixture/temp-dir.ts"

// 中身は架空。HOME と TSUKUMO_HOME は別々の一時ディレクトリへ向け、利用者の `~/Downloads` に触らない。

const tsukumoHome = useTempDir("report-export-wiring-home")
const userHome = useTempDir("report-export-wiring-user-home")

const FAKE_DRIVER = {
  kind: "fake",
  session: bundledFakeSession(),
  scene: undefined,
  sceneUntil: undefined,
} satisfies WiringDriver

const FILE_NAME = "架空のレポート.html"
const CONTENT = "<p>架空のレポート</p>"

afterEach(() => {
  vi.unstubAllEnvs()
})

function folderFor(driver: WiringDriver) {
  vi.stubEnv("TSUKUMO_HOME", tsukumoHome())
  vi.stubEnv("HOME", userHome())
  return wireReportExport(
    { driver, now: () => 0 },
    { state: () => INITIAL_SESSION_STATE, reportImageShelf: createReportImageShelf() },
  ).folder
}

describe("wireReportExport", () => {
  it("疑似セッションの駆動では、ホームの下に書き、利用者の Downloads に書かず、開きも表示もしない", async () => {
    const downloads = join(userHome(), "Downloads")
    await mkdir(downloads)
    const folder = folderFor(FAKE_DRIVER)

    const saved = await folder.write(CONTENT, () => FILE_NAME)

    const written = join(tsukumoHome(), "fake-report-export", FILE_NAME)
    expect(saved).toEqual({ kind: "written", path: written, fileName: FILE_NAME })
    expect(await readFile(written, "utf8")).toBe(CONTENT)
    expect(await readdir(downloads)).toEqual([])
    expect(await folder.openInBrowser(written)).toBe(false)
    expect(await folder.revealInFinder(written)).toBe(false)
  })

  it("本物のセッションの駆動では、利用者の Downloads に書く", async () => {
    const folder = folderFor({ kind: "sdk" })

    const saved = await folder.write(CONTENT, () => FILE_NAME)

    const written = join(userHome(), "Downloads", FILE_NAME)
    expect(saved).toEqual({ kind: "written", path: written, fileName: FILE_NAME })
    expect(await readFile(written, "utf8")).toBe(CONTENT)
    expect(existsSync(join(tsukumoHome(), "fake-report-export"))).toBe(false)
  })
})
