import { readFileSync } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  createMapViewReader,
  readMapBoxes,
} from "../../../../src/server/architecture-map/adapter/architecture-map-view.ts"
import {
  type MapViewedPorts,
  markMapViewed,
  readMapChanges,
} from "../../../../src/server/architecture-map/adapter/map-change-since-viewed.ts"
import {
  readViewedBase,
  writeViewedBase,
} from "../../../../src/server/architecture-map/adapter/map-viewed-base.ts"
import { RPC_PATH, type RpcClient } from "../../../../src/shared/rpc.ts"
import {
  closeRunningView,
  noCharacterAsset,
  noPromptImage,
  startView,
  TOKEN,
  viewOrigin,
} from "../../../fixture/view-server.ts"
import { sampleMap } from "../sample-map.ts"

const MAP_FILE_NAME = ".architecture-map.json"

let cwd = ""

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "architecture-map-procedure-"))
})

afterEach(async () => {
  await closeRunningView()
  await rm(cwd, { recursive: true, force: true })
})

/** 本物の読み口（作業ディレクトリは `cwd`）を載せて起こし、ブラウザと同じ型付きの client を返す。 */
async function clientOverRealPort(
  files: readonly string[] = [],
  commits: readonly { date: string; paths: readonly string[] }[] = [],
  counted = false,
): Promise<RpcClient> {
  const server = await startView(noCharacterAsset, noPromptImage, {
    readArchitectureMapView: createMapViewReader(cwd, {
      listFiles: () => Promise.resolve(files),
      stampFiles: () => Promise.resolve("index"),
      readChangeLog: () =>
        Promise.resolve(counted ? { kind: "read", commits } : { kind: "uncounted" }),
    }),
    readArchitectureMapBoxes: () => readMapBoxes(cwd),
  })
  const url = new URL(`${viewOrigin(server)}${RPC_PATH}`)
  url.searchParams.set("t", TOKEN)
  return createORPCClient(new RPCLink({ url: url.toString() }))
}

describe("architectureMap.view", () => {
  it("地図のファイルが無いリポジトリでは absent を返す", async () => {
    const client = await clientOverRealPort()

    expect(await client.architectureMap.view({ kind: "level", level: 1 })).toEqual({
      kind: "absent",
    })
  })

  it("壊れている・知らない版のファイルでは、理由つきの unreadable を返す", async () => {
    const client = await clientOverRealPort()

    await writeFile(join(cwd, MAP_FILE_NAME), "{ broken")
    expect(await client.architectureMap.view({ kind: "level", level: 1 })).toEqual({
      kind: "unreadable",
      reason: "not-json",
    })

    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify({ ...sampleMap(), version: 2 }))
    expect(await client.architectureMap.view({ kind: "level", level: 1 })).toEqual({
      kind: "unreadable",
      reason: "newer-version",
    })
  })

  it("縮尺を指して全体の図を、箱を指してその子の図を引ける", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const client = await clientOverRealPort()

    const whole = await client.architectureMap.view({ kind: "level", level: 1 })
    const focused = await client.architectureMap.view({ kind: "focus", box: "frontend" })

    expect(whole.kind === "ready" ? whole.view.boxes.map((box) => box.id) : []).toEqual([
      "app",
      "server",
      "vault",
    ])
    expect(focused.kind === "ready" ? focused.view.focus?.id : "").toBe("app")
  })

  it("一覧を渡すと外でない箱に fileCount が載り、空の一覧なら載らない", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const files = ["src/ui/a.ts", "src/ui/b.ts", "src/view/c.ts", "src/server/d.ts", "README.md"]
    const counted = await (
      await clientOverRealPort(files)
    ).architectureMap.view({
      kind: "level",
      level: 1,
    })
    const uncounted = await (
      await clientOverRealPort()
    ).architectureMap.view({
      kind: "level",
      level: 1,
    })

    const countOf = (response: typeof counted, id: string) =>
      response.kind === "ready" ? response.view.boxes.find((box) => box.id === id)?.fileCount : -1
    expect(countOf(counted, "app")).toBe(3)
    expect(countOf(counted, "vault")).toBeUndefined()
    expect(countOf(uncounted, "app")).toBeUndefined()
  })

  it("履歴を渡すと外でない箱に changeFrequency が載り、読めないときは載らない", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const commits = [
      { date: "2026-11-20", paths: ["src/ui/a.ts"] },
      { date: "2026-11-25", paths: ["src/ui/b.ts", "README.md"] },
    ]
    const counted = await (
      await clientOverRealPort([], commits, true)
    ).architectureMap.view({ kind: "level", level: 1 })
    const uncounted = await (
      await clientOverRealPort()
    ).architectureMap.view({ kind: "level", level: 1 })

    const frequencyOf = (response: typeof counted, id: string) =>
      response.kind === "ready"
        ? response.view.boxes.find((box) => box.id === id)?.changeFrequency
        : undefined
    expect(frequencyOf(counted, "app")).toEqual({ commitCount: 2, lastChangedOn: "2026-11-25" })
    expect(frequencyOf(counted, "vault")).toBeUndefined()
    expect(frequencyOf(uncounted, "app")).toBeUndefined()
  })

  it("paths の外を指す入口は外れ、全部外れた箱には entrypoints が無い", async () => {
    const map = sampleMap()
    const entrypointsOf: Readonly<Record<string, readonly string[]>> = {
      app: ["src/server/index.ts", "src/ui/index.ts"],
      server: ["src/ui/index.ts"],
    }
    const boxes = map.boxes.map((box) => ({ ...box, entrypoints: entrypointsOf[box.id] }))
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify({ ...map, boxes }))

    const response = await (
      await clientOverRealPort()
    ).architectureMap.view({ kind: "level", level: 1 })

    const boxOf = (id: string) =>
      response.kind === "ready" ? response.view.boxes.find((box) => box.id === id) : undefined
    expect(boxOf("app")?.entrypoints).toEqual(["src/ui/index.ts"])
    expect(boxOf("server")).not.toHaveProperty("entrypoints")
  })

  it("指した箱が無い・子を持たないときは unfocusable を返す", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const client = await clientOverRealPort()

    expect(await client.architectureMap.view({ kind: "focus", box: "nowhere" })).toEqual({
      kind: "unfocusable",
      reason: "unknown-box",
    })
    expect(await client.architectureMap.view({ kind: "focus", box: "vault" })).toEqual({
      kind: "unfocusable",
      reason: "no-children",
    })
  })

  it("boxes は索引を ready で、地図が無いときは absent で返す", async () => {
    const client = await clientOverRealPort()
    expect(await client.architectureMap.boxes()).toEqual({ kind: "absent" })

    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const response = await client.architectureMap.boxes()

    expect(response.kind === "ready" ? response.boxes.map((box) => box.id) : []).toContain(
      "src/ui/part",
    )
  })

  it("縮尺が 1・2・3 の外なら、口へ渡す前に契約が断る", async () => {
    const server = await startView(noCharacterAsset, noPromptImage)

    const response = await fetch(
      `${viewOrigin(server)}${RPC_PATH}/architectureMap/view?t=${TOKEN}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ json: { kind: "level", level: 4 } }),
      },
    )

    expect(response.status).toBe(400)
  })
})

type SinceLog = Awaited<ReturnType<MapViewedPorts["listCommitsSince"]>>

/** 基準の記憶は本物のファイル、HEAD と履歴だけ手で決める。 */
async function clientWithViewed(head: string, sinceBase: (base: string) => SinceLog) {
  const basePath = join(cwd, "architecture-map-viewed.json")
  const ports: MapViewedPorts = {
    readBase: () => readViewedBase(cwd, basePath),
    writeBase: (commit) => writeViewedBase(cwd, commit, basePath),
    readHead: () => Promise.resolve({ kind: "read", sha: head }),
    listCommitsSince: (base) => Promise.resolve(sinceBase(base)),
  }
  const server = await startView(noCharacterAsset, noPromptImage, {
    readArchitectureMapChanges: () => readMapChanges(cwd, ports),
    markArchitectureMapViewed: () => markMapViewed(ports),
  })
  const url = new URL(`${viewOrigin(server)}${RPC_PATH}`)
  url.searchParams.set("t", TOKEN)
  const client: RpcClient = createORPCClient(new RPCLink({ url: url.toString() }))
  return { client, basePath }
}

describe("architectureMap.changesSinceViewed / markViewed", () => {
  const commits = [
    { date: "2026-11-25", paths: ["src/ui/b.ts", "README.md"] },
    { date: "2026-11-20", paths: ["src/ui/part/a.ts", "src/server/store/x.ts"] },
  ]

  it("基準があれば、変わったモジュールだけを commit の数で返し、基準は進めない", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const { client, basePath } = await clientWithViewed("head1", () => ({
      kind: "read",
      commits,
    }))
    writeViewedBase(cwd, "base0", basePath)

    const response = await client.architectureMap.changesSinceViewed()

    expect(response).toEqual({
      kind: "ready",
      modules: [
        { id: "app", commitCount: 2 },
        { id: "app/ui", commitCount: 2 },
        { id: "src/ui/part", commitCount: 1 },
        { id: "server", commitCount: 1 },
        { id: "server/store", commitCount: 1 },
        { id: "src/server/store", commitCount: 1 },
      ],
    })
    expect(readViewedBase(cwd, basePath)).toEqual({ kind: "known", commit: "base0" })
  })

  it("基準が無いときと祖先でないときは、数を返さず incomparable", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const { client, basePath } = await clientWithViewed("head1", () => ({ kind: "not-ancestor" }))

    expect(await client.architectureMap.changesSinceViewed()).toEqual({
      kind: "incomparable",
      reason: "no-base",
    })

    writeViewedBase(cwd, "gone", basePath)
    expect(await client.architectureMap.changesSinceViewed()).toEqual({
      kind: "incomparable",
      reason: "not-ancestor",
    })
  })

  it("見終えたあとは基準が HEAD に進み、変更は無くなる。記憶はファイルに残る", async () => {
    await writeFile(join(cwd, MAP_FILE_NAME), JSON.stringify(sampleMap()))
    const { client, basePath } = await clientWithViewed("head1", (base) =>
      base === "head1" ? { kind: "read", commits: [] } : { kind: "read", commits },
    )
    writeViewedBase(cwd, "base0", basePath)

    expect(await client.architectureMap.markViewed()).toEqual({ kind: "marked" })

    expect(await client.architectureMap.changesSinceViewed()).toEqual({
      kind: "ready",
      modules: [],
    })
    expect(JSON.parse(readFileSync(basePath, "utf8"))).toEqual({
      v: 1,
      entries: [{ cwd, commit: "head1" }],
    })
  })
})
