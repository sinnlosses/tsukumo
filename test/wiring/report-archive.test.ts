import { existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import type { DiagnosticEntry } from "../../src/shared/diagnostic/diagnostic-record.ts"
import { failureDiagnostic } from "../../src/wiring/failure-diagnostic.ts"
import { wireReportArchive } from "../../src/wiring/report-archive.ts"
import type { WiringDriver } from "../../src/wiring/wiring-context.ts"
import { bundledFakeSession } from "../fixture/bundled-fake-session.ts"
import { reportArchiveEntry } from "../fixture/report-archive.ts"
import { useTempDir } from "../fixture/temp-dir.ts"

// 中身は架空。HOME と TSUKUMO_HOME は一時ディレクトリへ向け、利用者の `~/.tsukumo` に触らない。

const home = useTempDir("report-archive-wiring")

const FAKE_DRIVER = {
  kind: "fake",
  session: bundledFakeSession(),
  scenes: [],
  sceneUntil: undefined,
} satisfies WiringDriver

const ENTRY = reportArchiveEntry("2026-01-02-030405-toolu_1", { conclusion: "架空の保存した結論" })

afterEach(() => {
  vi.unstubAllEnvs()
})

function archiveOf(driver: WiringDriver) {
  vi.stubEnv("HOME", home())
  vi.stubEnv("TSUKUMO_HOME", join(home(), ".tsukumo"))
  const diagnostics: DiagnosticEntry[] = []
  const log = {
    append: (entries: readonly DiagnosticEntry[]) => {
      diagnostics.push(...entries)
    },
    readRange: () => [],
  }
  return {
    archive: wireReportArchive(
      driver,
      failureDiagnostic(log, () => 1_000),
    ),
    diagnostics,
  }
}

const placeOf = (name: string): string => join(home(), ".tsukumo", name)

describe("wireReportArchive", () => {
  it("疑似セッションの駆動では、利用者の一覧と別の置き場にだけ書く", async () => {
    const { archive } = archiveOf(FAKE_DRIVER)

    await archive.put(ENTRY, [])

    expect(existsSync(join(placeOf("fake-report-archive"), "2026-01-02", "030405-toolu_1"))).toBe(
      true,
    )
    expect(existsSync(placeOf("report-archive"))).toBe(false)
  })

  it("本物のセッションの駆動では、利用者の一覧の置き場に書く", async () => {
    const { archive } = archiveOf({ kind: "sdk" })

    await archive.put(ENTRY, [])

    expect(existsSync(join(placeOf("report-archive"), "2026-01-02", "030405-toolu_1"))).toBe(true)
    expect(existsSync(placeOf("fake-report-archive"))).toBe(false)
  })

  it("疑似セッションが保存した1件は、本物のセッションの一覧に出ない", async () => {
    const { archive: fake } = archiveOf(FAKE_DRIVER)
    await fake.put(ENTRY, [])

    expect(await fake.list()).toMatchObject({ kind: "listed", rows: [{ id: ENTRY.id }] })
    expect(await archiveOf({ kind: "sdk" }).archive.list()).toEqual({ kind: "listed", rows: [] })
  })

  it("書けなかった足跡は決まった語だけで、保存する中身・パス・タスクを持たない", async () => {
    writeFileSync(join(home(), ".tsukumo"), "ディレクトリでない")
    const { archive, diagnostics } = archiveOf({ kind: "sdk" })

    await archive.put(ENTRY, [])

    expect(diagnostics).toEqual([
      {
        flow: "swallowed-failure",
        at: 1_000,
        place: { feature: "report", place: "archive-write" },
        errorName: "Error",
        errorCode: "other",
      },
    ])
  })
})
