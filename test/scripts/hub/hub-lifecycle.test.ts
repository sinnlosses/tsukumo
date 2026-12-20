// ハブを子プロセスとして起こし、所在のファイルの出し入れを外から見る。ホストは none で、タブは開かない。

import { type ChildProcess, spawn } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { afterEach, describe, expect, test, vi } from "vitest"

import { readHubLocation } from "../../../scripts/hub/hub-location.ts"
import { roomGridStopAllPath } from "../../../scripts/hub/room-grid.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const HUB_ENTRY = new URL("../../../scripts/hub/open-room-grid.ts", import.meta.url).pathname
const WAIT_OPTIONS = { timeout: 20_000, interval: 50 }

const home = useTempDir("hub-lifecycle")
const hubs: ChildProcess[] = []

afterEach(() => {
  for (const hub of hubs.splice(0)) {
    hub.kill("SIGKILL")
  }
})

function locationPath(): string {
  return join(home(), "hub-location.json")
}

function startHub(args: readonly string[] = []): ChildProcess {
  const hub = spawn(process.execPath, [HUB_ENTRY, ...args], {
    cwd: home(),
    env: { ...process.env, TSUKUMO_HOME: home(), TSUKUMO_HOST: "none" },
    stdio: ["ignore", "ignore", "ignore"],
  })
  hubs.push(hub)
  return hub
}

function exited(hub: ChildProcess): Promise<number | undefined> {
  if (hub.exitCode !== null) {
    return Promise.resolve(hub.exitCode)
  }
  return new Promise((resolve) => {
    hub.once("exit", (code) => {
      resolve(code ?? undefined)
    })
  })
}

async function waitForLocation(hub: ChildProcess): Promise<void> {
  await vi.waitFor(() => {
    expect(JSON.parse(readFileSync(locationPath(), "utf8"))).toMatchObject({ pid: hub.pid })
  }, WAIT_OPTIONS)
}

describe("ハブの所在", () => {
  test.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)(
    "動いているあいだ 0600 であり、%s で終わったあとは消えている",
    async (signal) => {
      const hub = startHub()
      await waitForLocation(hub)
      expect(statSync(locationPath()).mode & 0o777).toBe(0o600)

      hub.kill(signal)
      await exited(hub)

      expect(existsSync(locationPath())).toBe(false)
    },
    30_000,
  )
})

describe("全部止めて終わる", () => {
  test("ハブのページからの頼みでハブが終わり、所在が消える", async () => {
    const hub = startHub()
    await waitForLocation(hub)
    const read = readHubLocation(locationPath())
    expect(read.kind).toBe("present")
    const gridUrl = new URL(read.kind === "present" ? read.location.url : "")

    const response = await fetch(
      new URL(roomGridStopAllPath(gridUrl.searchParams.get("t") ?? ""), gridUrl),
      { method: "POST", headers: { origin: gridUrl.origin } },
    )

    expect(response.status).toBe(202)
    await exited(hub)
    expect(existsSync(locationPath())).toBe(false)
  }, 30_000)
})

describe("打ち直し", () => {
  test("ハブが動いているあいだにもう1つ打つと、新しく起こさずに 0 で終わり、前のハブが所在を持ったまま動き続ける", async () => {
    const first = startHub()
    await waitForLocation(first)

    const second = startHub()

    expect(await exited(second)).toBe(0)
    expect(first.exitCode).toBeNull()
    expect(JSON.parse(readFileSync(locationPath(), "utf8"))).toMatchObject({ pid: first.pid })
  }, 30_000)
})
