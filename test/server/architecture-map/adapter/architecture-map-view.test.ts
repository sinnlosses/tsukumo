import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  type ChangeLog,
  createMapViewReader,
  type MapViewPorts,
} from "../../../../src/server/architecture-map/adapter/architecture-map-view.ts"
import type { MapViewResponse } from "../../../../src/shared/architecture-map/map-view.ts"
import { sampleMap } from "../sample-map.ts"

const MAP_FILE_NAME = ".architecture-map.json"
const FILES = ["src/ui/a.ts", "src/ui/b.ts", "src/view/c.ts", "src/server/d.ts", "README.md"]
const COUNTED: ChangeLog = {
  kind: "read",
  commits: [{ date: "2026-11-20", paths: ["src/ui/a.ts"] }],
}
const WHOLE = { kind: "level", level: 1 } as const

let cwd = ""

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "architecture-map-view-"))
  await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
})

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true })
})

/** 一覧と履歴を読んだ回数を数える口。`gate` を渡すと最初の一覧の読みがそこで待つ。 */
function countingPorts(
  options: {
    readonly files?: () => readonly string[]
    readonly stamp?: () => string
    readonly gate?: Promise<void>
  } = {},
) {
  const counts = { listFiles: 0, readChangeLog: 0 }
  const firstListing = Promise.withResolvers<void>()
  const ports: MapViewPorts = {
    listFiles: async () => {
      counts.listFiles += 1
      if (counts.listFiles === 1) {
        firstListing.resolve()
        await options.gate
      }
      return options.files?.() ?? FILES
    },
    stampFiles: () => Promise.resolve(options.stamp?.() ?? "index-1"),
    readChangeLog: () => {
      counts.readChangeLog += 1
      return Promise.resolve(COUNTED)
    },
  }
  return { ports, counts, firstListing: firstListing.promise }
}

function fileCountOf(response: MapViewResponse, id: string): number | undefined {
  return response.kind === "ready"
    ? response.view.boxes.find((box) => box.id === id)?.fileCount
    : undefined
}

describe("createMapViewReader", () => {
  it("刻印が同じあいだは、同時の2本でも続けて引いても一覧と履歴を1回しか読まない", async () => {
    const { ports, counts } = countingPorts()
    const read = createMapViewReader(cwd, ports)

    const [first, second] = await Promise.all([read(WHOLE), read(WHOLE)])
    const third = await read(WHOLE)

    expect(counts).toEqual({ listFiles: 1, readChangeLog: 1 })
    expect([first, second, third].map((response) => fileCountOf(response, "app"))).toEqual([
      3, 3, 3,
    ])
  })

  it("索引の刻印が変わると読み直し、変わらないあいだは読み直さない", async () => {
    const listed = { stamp: "index-1", files: FILES }
    const { ports, counts } = countingPorts({
      stamp: () => listed.stamp,
      files: () => listed.files,
    })
    const read = createMapViewReader(cwd, ports)
    await read(WHOLE)

    listed.stamp = "index-2"
    listed.files = [...FILES, "src/ui/e.ts"]
    const changed = await read(WHOLE)
    await read(WHOLE)

    expect(fileCountOf(changed, "app")).toBe(4)
    expect(counts.listFiles).toBe(2)
  })

  it("地図のファイルが書き換わると、新しい地図で読み直す", async () => {
    const { ports, counts } = countingPorts()
    const read = createMapViewReader(cwd, ports)
    await read(WHOLE)

    const map = sampleMap()
    const boxes = map.boxes.map((box) => (box.id === "app" ? { ...box, title: "画面" } : box))
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify({ ...map, boxes }))
    const changed = await read(WHOLE)

    expect(
      changed.kind === "ready" ? changed.view.boxes.find((box) => box.id === "app")?.title : "",
    ).toBe("画面")
    expect(counts.listFiles).toBe(2)
  })

  it("一覧が空の回は使い回さず、次の呼び出しで数え直す", async () => {
    const listing: { files: readonly string[] } = { files: [] }
    const { ports, counts } = countingPorts({ files: () => listing.files })
    const read = createMapViewReader(cwd, ports)

    const uncounted = await read(WHOLE)
    listing.files = FILES
    const counted = await read(WHOLE)

    expect(fileCountOf(uncounted, "app")).toBeUndefined()
    expect(fileCountOf(counted, "app")).toBe(3)
    expect(counts.listFiles).toBe(2)
  })

  it("ADR の題は使い回さず、呼び出しのたびに読む", async () => {
    const map = sampleMap()
    const adrPath = "decisions/0007-screen.md"
    const boxes = map.boxes.map((box) =>
      box.id === "app" ? { ...box, links: { adr: [adrPath] } } : box,
    )
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify({ ...map, boxes }))
    await mkdir(join(cwd, "decisions"), { recursive: true })
    const { ports } = countingPorts()
    const read = createMapViewReader(cwd, ports)
    const adrTitleOf = (response: MapViewResponse) =>
      response.kind === "ready"
        ? response.view.boxes.find((box) => box.id === "app")?.adrs?.[0]?.title
        : undefined

    await writeFile(join(cwd, adrPath), "# 架空の決定\n")
    const before = await read(WHOLE)
    await writeFile(join(cwd, adrPath), "# 架空の決定の改題\n")
    const after = await read(WHOLE)

    expect([adrTitleOf(before), adrTitleOf(after)]).toEqual(["架空の決定", "架空の決定の改題"])
  })

  it("待ち手が全員中断すると、箱の計算へ進まずに AbortError で抜け、次の呼び出しで作り直す", async () => {
    const gate = Promise.withResolvers<void>()
    const { ports, counts, firstListing } = countingPorts({ gate: gate.promise })
    const read = createMapViewReader(cwd, ports)
    const aborter = new AbortController()

    const aborted = read(WHOLE, aborter.signal)
    await firstListing
    aborter.abort()
    gate.resolve()

    await expect(aborted).rejects.toMatchObject({ name: "AbortError" })
    const next = await read(WHOLE)
    expect(fileCountOf(next, "app")).toBe(3)
    expect(counts).toEqual({ listFiles: 2, readChangeLog: 1 })
  })

  it("同時の2本のうち1本だけ中断しても、もう1本は同じ計算の結果を受け取る", async () => {
    const gate = Promise.withResolvers<void>()
    const { ports, counts, firstListing } = countingPorts({ gate: gate.promise })
    const secondStamp = Promise.withResolvers<void>()
    let stamps = 0
    const read = createMapViewReader(cwd, {
      ...ports,
      stampFiles: () => {
        stamps += 1
        if (stamps === 2) {
          secondStamp.resolve()
        }
        return Promise.resolve("index-1")
      },
    })
    const aborter = new AbortController()

    const aborted = read(WHOLE, aborter.signal)
    await firstListing
    const kept = read(WHOLE, new AbortController().signal)
    await secondStamp.promise
    await new Promise((resolve) => setImmediate(resolve))
    aborter.abort()
    gate.resolve()

    await expect(aborted).rejects.toMatchObject({ name: "AbortError" })
    expect(fileCountOf(await kept, "app")).toBe(3)
    expect(counts.listFiles).toBe(1)
  })

  it("中断済みの signal で呼ぶと、何も読まずに AbortError で抜ける", async () => {
    const { ports, counts } = countingPorts()
    const read = createMapViewReader(cwd, ports)

    await expect(read(WHOLE, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" })
    expect(counts).toEqual({ listFiles: 0, readChangeLog: 0 })
  })
})
