import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it, vi } from "vitest"

import { createReportArchiveStore } from "../../../../src/server/report/adapter/report-archive-file.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { reportOfDrawn } from "../../../fixture/report-event.ts"
import { knownRestored } from "../../../fixture/restored-event.ts"
import { createStubDriver } from "../../../fixture/session-driver.ts"
import { CHARACTER_EVENT, requestEvent } from "../../../fixture/session-event.ts"
import { launchWith, sessionInfo } from "../../../fixture/session-manager-record.ts"
import { createSessionManager, waitForBatch } from "../../../fixture/session-manager.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const root = useTempDir("session-report-archive")

// PNG の印と、320x180 を書いた IHDR の頭だけの架空のバイト列。
const SIZED_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x01,
  0x40, 0, 0, 0, 0xb4,
])

const TURN_FINISHED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

const picturedTaskReport = (toolUseId: string, taskId: string): SessionEvent =>
  reportOfDrawn({
    toolUseId,
    task: { kind: "task", id: taskId, name: "架空の作業", outcome: "finished", genre: "work" },
    sections: [
      {
        heading: "",
        blocks: [
          {
            kind: "image",
            path: "fictional/after.png",
            caption: "",
            notes: [],
            fold: "",
            aside: "",
          },
        ],
      },
    ],
  })

async function startArchivingManager(directory: string) {
  const stub = createStubDriver()
  const failures: unknown[] = []
  const manager = createSessionManager({
    readReportImage: () => ({
      kind: "read",
      image: { mediaType: "image/png", content: SIZED_PNG },
    }),
    reportArchive: createReportArchiveStore({
      directory,
      reportFailure: (error) => {
        failures.push(error)
      },
    }),
    launchSession: launchWith(stub),
  })
  await waitForBatch()
  return { manager, stub, failures }
}

function storedReports(): readonly unknown[] {
  return readdirSync(root(), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith("report.json") && !path.includes(".tmp"))
    .map((path): unknown => JSON.parse(readFileSync(join(root(), path), "utf8")))
}

describe("最終レポートの保存", () => {
  it("駆動から届いた仕事のターンの報告を、描いた画像と一緒に保存し、復元した再生の報告は保存しない", async () => {
    const { stub } = await startArchivingManager(root())
    stub.emitRestored(
      knownRestored([
        requestEvent("前のセッションの架空の依頼"),
        picturedTaskReport("toolu_restored", "T-restored"),
        TURN_FINISHED,
      ]),
    )

    stub.emit(CHARACTER_EVENT)
    stub.emit(sessionInfo("claude-session-1"))
    stub.emit(requestEvent())
    stub.emit(picturedTaskReport("toolu_live", "T-live"))
    stub.emit(TURN_FINISHED)

    await vi.waitFor(() => {
      expect(storedReports()).toHaveLength(1)
    })
    expect(storedReports()).toMatchObject([
      {
        sessionId: "claude-session-1",
        task: { id: "T-live" },
        images: [{ path: "fictional/after.png", file: "1.png", width: 320, height: 180 }],
      },
    ])
  })

  it("保存に失敗しても、報告とターンの終わりは画面の状態に入り、次のターンも進む", async () => {
    const occupied = join(root(), "occupied")
    writeFileSync(occupied, "ディレクトリでない")
    const { manager, stub, failures } = await startArchivingManager(occupied)

    stub.emit(sessionInfo("claude-session-1"))
    stub.emit(requestEvent())
    stub.emit(picturedTaskReport("toolu_live", "T-live"))
    stub.emit(TURN_FINISHED)
    await vi.waitFor(() => {
      expect(failures).toHaveLength(1)
    })
    stub.emit(requestEvent("次の架空の依頼"))

    expect(manager.commandSession.state().records.map((record) => record.kind)).toEqual([
      "request",
      "report",
      "request",
    ])
    expect(existsSync(join(occupied, "report.json"))).toBe(false)
  })
})
