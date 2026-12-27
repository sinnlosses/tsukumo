import { type ChildProcess, spawn } from "node:child_process"
import { closeSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"
import { pathToFileURL } from "node:url"

import { afterEach, describe, expect, it } from "vitest"

import { REPOSITORY_ROOT } from "../../../../scripts/shared/repository-root.ts"
import {
  holdServerPlace,
  readServerStanding,
} from "../../../../src/server/resident/adapter/server-location-file.ts"
import type { ServerLocation } from "../../../../src/server/resident/core/server-standing.ts"
import { runSubprocessOrThrow } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("server-location")

const holders: ChildProcess[] = []

afterEach(() => {
  for (const holder of holders.splice(0)) {
    holder.kill("SIGKILL")
  }
})

function place() {
  return {
    locationPath: join(dir(), "server-location.json"),
    lockPath: join(dir(), "server-location.lock"),
  }
}

function locationOf(pid: number): ServerLocation {
  return {
    pid,
    port: 7330,
    url: "http://127.0.0.1:7330/?t=架空のトークン",
    commit: "0123456789abcdef0123456789abcdef01234567",
  }
}

function putLocation(pid: number): void {
  writeFileSync(place().locationPath, JSON.stringify(locationOf(pid)))
}

async function endedPid(): Promise<number> {
  return Number(
    await runSubprocessOrThrow(process.execPath, [
      "-e",
      "process.stdout.write(String(process.pid))",
    ]),
  )
}

/** 別のプロセスで錠前を握り、`publishes` なら自分の所在を書く。握って書き終えた pid を返す。 */
async function startHolder(publishes: boolean): Promise<number> {
  const modulePath = join(REPOSITORY_ROOT, "src/server/resident/adapter/server-location-file.ts")
  const script = `
    const { holdServerPlace } = await import(${JSON.stringify(pathToFileURL(modulePath).href)})
    const held = await holdServerPlace(${JSON.stringify(place())})
    if (${String(publishes)}) {
      held.place.publish({ ...${JSON.stringify(locationOf(0))}, pid: process.pid })
    }
    process.stdout.write(held.kind)
    setInterval(() => {}, 60_000)
  `
  const holder = spawn(process.execPath, ["--input-type=module", "-e", script], {
    stdio: ["ignore", "pipe", "inherit"],
  })
  holders.push(holder)
  const said = await new Promise<string>((resolve) => {
    holder.stdout.once("data", (chunk: Buffer) => {
      resolve(chunk.toString())
    })
  })
  expect(said).toBe("held")
  return holder.pid ?? 0
}

describe("readServerStanding", () => {
  it("何も無ければ absent", () => {
    expect(readServerStanding(place())).toEqual({ kind: "absent" })
  })

  it("死んだ pid の所在は absent と読み、消さない", async () => {
    putLocation(await endedPid())

    expect(readServerStanding(place())).toEqual({ kind: "absent" })
    expect(existsSync(place().locationPath)).toBe(true)
  })
})

describe("holdServerPlace", () => {
  it("死んだ pid の所在を消し、自分の所在を利用者だけが読める権限で書き、消せる", async () => {
    putLocation(await endedPid())
    const held = await holdServerPlace(place())
    if (held.kind !== "held") {
      throw new Error("握れなかった")
    }
    expect(existsSync(place().locationPath)).toBe(false)

    held.place.publish(locationOf(process.pid))
    expect(JSON.parse(readFileSync(place().locationPath, "utf8"))).toEqual(locationOf(process.pid))
    expect(statSync(place().locationPath).mode & 0o777).toBe(0o600)

    held.place.withdraw()
    expect(existsSync(place().locationPath)).toBe(false)
  })
})

describe.runIf(process.platform === "darwin")("常駐のサーバの錠前", () => {
  it("動いているサーバの所在を読め、2つめは断られて所在を変えない", async () => {
    const pid = await startHolder(true)

    expect(readServerStanding(place())).toEqual({ kind: "running", location: locationOf(pid) })
    expect(await holdServerPlace(place())).toEqual({ kind: "taken" })
    expect(readServerStanding(place())).toEqual({ kind: "running", location: locationOf(pid) })
  })

  it("握られていて所在が無ければ unsettled", async () => {
    await startHolder(false)

    expect(readServerStanding(place())).toEqual({ kind: "unsettled" })
  })

  it("pid は生きているが錠前の持ち主がいない所在は absent と読み、次に握った側が消す", async () => {
    putLocation(process.pid)
    writeFileSync(place().lockPath, "")

    expect(readServerStanding(place())).toEqual({ kind: "absent" })
    expect(existsSync(place().locationPath)).toBe(true)

    expect((await holdServerPlace(place())).kind).toBe("held")
    expect(existsSync(place().locationPath)).toBe(false)
    expect(existsSync(place().lockPath)).toBe(true)
  })

  it("持ち主が SIGKILL で終わると、次のサーバが握れる", async () => {
    await startHolder(true)
    const [holder] = holders
    const ended = new Promise((resolve) => holder?.once("exit", resolve))
    holder?.kill("SIGKILL")
    await ended

    expect(readServerStanding(place())).toEqual({ kind: "absent" })
    expect((await holdServerPlace(place())).kind).toBe("held")
  })

  it("錠前を継いだ後継は、前のサーバが放したあとも握り、書くまでは前のサーバの所在を消さない", async () => {
    const held = await holdServerPlace(place())
    if (held.kind !== "held" || held.place.lockFd === undefined) {
      throw new Error("握れなかった")
    }
    held.place.publish(locationOf(process.pid))
    const modulePath = join(REPOSITORY_ROOT, "src/server/resident/adapter/server-location-file.ts")
    const script = `
      const { adoptServerPlace } = await import(${JSON.stringify(pathToFileURL(modulePath).href)})
      const adopted = adoptServerPlace(${JSON.stringify(place())}, 4)
      adopted.withdraw()
      process.stdout.write("adopted")
      setInterval(() => {}, 60_000)
    `
    const successor = spawn(process.execPath, ["--input-type=module", "-e", script], {
      stdio: ["ignore", "pipe", "inherit", "ignore", held.place.lockFd],
    })
    holders.push(successor)
    await new Promise((resolve) => successor.stdout?.once("data", resolve))
    expect(existsSync(place().locationPath)).toBe(true)

    closeSync(held.place.lockFd)

    expect(await holdServerPlace(place())).toEqual({ kind: "taken" })
  })

  it("調べる側の一瞬の共有の錠があっても握れる", async () => {
    writeFileSync(place().lockPath, "")
    const script = `
      const { openSync, constants } = require("node:fs")
      openSync(${JSON.stringify(place().lockPath)}, constants.O_RDONLY | 0x10)
      process.stdout.write("shared")
      setTimeout(() => {}, 150)
    `
    const inspector = spawn(process.execPath, ["-e", script], {
      stdio: ["ignore", "pipe", "inherit"],
    })
    holders.push(inspector)
    await new Promise((resolve) => inspector.stdout.once("data", resolve))

    expect((await holdServerPlace(place())).kind).toBe("held")
  })
})
