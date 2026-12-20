import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import {
  type HubLocation,
  type HubLocationExpectation,
  readHubLocation,
  removeHubLocation,
  resolveHubStart,
  writeHubLocation,
} from "../../../scripts/hub/hub-location.ts"
import type { ReopenAnswer, ReopenRequest } from "../../../scripts/hub/reopen-hub.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const dir = useTempDir("hub-location")

const LOCATION = {
  pid: 4242,
  port: 51234,
  url: "http://127.0.0.1:51234/room-grid?t=架空の鍵",
} satisfies HubLocation

function locationPath(): string {
  return join(dir(), "home", "hub-location.json")
}

function writtenLocation(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"))
}

describe("writeHubLocation", () => {
  test("ホームが無くても作って書き、利用者だけが読み書きできる権限にする", () => {
    writeHubLocation(locationPath(), LOCATION)

    expect(statSync(locationPath()).mode & 0o777).toBe(0o600)
    expect(writtenLocation(locationPath())).toEqual(LOCATION)
  })
})

describe("readHubLocation", () => {
  test("ファイルが無ければ absent", () => {
    expect(readHubLocation(locationPath())).toEqual({ kind: "absent" })
  })

  test.each([
    ["JSON として読めない", "{"],
    ["形が違う", JSON.stringify({ pid: "4242", port: 51234, url: LOCATION.url })],
  ])("%s中身は broken", (_name, content) => {
    const path = join(dir(), "hub-location.json")
    writeFileSync(path, content)

    expect(readHubLocation(path)).toEqual({ kind: "broken" })
  })

  test("書いた所在は present で読める", () => {
    writeHubLocation(locationPath(), LOCATION)

    expect(readHubLocation(locationPath())).toEqual({ kind: "present", location: LOCATION })
  })
})

describe("resolveHubStart", () => {
  const REQUEST = { cwd: "/架空/作業場", count: 2 } satisfies ReopenRequest
  const PRESENT = { kind: "present", location: LOCATION } as const

  async function resolve(situation: {
    readonly read: ReturnType<typeof readHubLocation>
    readonly alive: boolean
    readonly answer: ReopenAnswer
  }) {
    const asked: ReopenRequest[] = []
    const removed: HubLocationExpectation[] = []
    const start = await resolveHubStart(REQUEST, {
      read: () => situation.read,
      isAlive: (pid) => situation.alive && pid === LOCATION.pid,
      ask: (location, request) => {
        expect(location).toEqual(LOCATION)
        asked.push(request)
        return Promise.resolve(situation.answer)
      },
      remove: (expected) => {
        removed.push(expected)
      },
    })
    return { start, asked, removed }
  }

  test.each([
    {
      name: "所在が無い",
      situation: { read: { kind: "absent" }, alive: false, answer: { kind: "accepted" } },
      expected: { start: { kind: "start-new" }, asked: [], removed: [] },
    },
    {
      name: "所在の pid が生きていない",
      situation: { read: PRESENT, alive: false, answer: { kind: "accepted" } },
      expected: {
        start: { kind: "start-new" },
        asked: [],
        removed: [{ kind: "pid", pid: LOCATION.pid }],
      },
    },
    {
      name: "生きているハブが答えない",
      situation: { read: PRESENT, alive: true, answer: { kind: "no-answer" } },
      expected: {
        start: { kind: "start-new" },
        asked: [REQUEST],
        removed: [{ kind: "pid", pid: LOCATION.pid }],
      },
    },
    {
      name: "生きているハブが受けた",
      situation: { read: PRESENT, alive: true, answer: { kind: "accepted" } },
      expected: { start: { kind: "reopened", url: LOCATION.url }, asked: [REQUEST], removed: [] },
    },
    {
      name: "生きているハブが本文を断った",
      situation: {
        read: PRESENT,
        alive: true,
        answer: { kind: "rejected", reason: "実在するディレクトリでない" },
      },
      expected: {
        start: { kind: "failed", reason: "実在するディレクトリでない" },
        asked: [REQUEST],
        removed: [],
      },
    },
    {
      name: "所在が壊れている",
      situation: { read: { kind: "broken" }, alive: true, answer: { kind: "accepted" } },
      expected: { start: { kind: "start-new" }, asked: [], removed: [{ kind: "broken" }] },
    },
  ] as const)("$name", async ({ situation, expected }) => {
    expect(await resolve(situation)).toEqual(expected)
  })
})

describe("removeHubLocation", () => {
  test("中の pid が渡した pid なら消す", () => {
    writeHubLocation(locationPath(), LOCATION)

    removeHubLocation(locationPath(), { kind: "pid", pid: LOCATION.pid })

    expect(existsSync(locationPath())).toBe(false)
  })

  test("中の pid が渡した pid でなければ消さない（あいだに起きた別のハブの所在）", () => {
    writeHubLocation(locationPath(), LOCATION)

    removeHubLocation(locationPath(), { kind: "pid", pid: LOCATION.pid + 1 })

    expect(writtenLocation(locationPath())).toEqual(LOCATION)
  })

  test.each([
    ["JSON として読めない", "{"],
    ["形が違う", JSON.stringify({ pid: "4242", port: 51234, url: LOCATION.url })],
  ])("%s中身は、broken を渡すと消し、pid を渡しても消さない", (_name, content) => {
    const path = join(dir(), "hub-location.json")
    writeFileSync(path, content)

    removeHubLocation(path, { kind: "pid", pid: LOCATION.pid })
    expect(existsSync(path)).toBe(true)

    removeHubLocation(path, { kind: "broken" })
    expect(existsSync(path)).toBe(false)
  })

  test("broken を渡しても、中身が読める所在は消さない", () => {
    writeHubLocation(locationPath(), LOCATION)

    removeHubLocation(locationPath(), { kind: "broken" })

    expect(writtenLocation(locationPath())).toEqual(LOCATION)
  })

  test("無いファイルを消しても投げない", () => {
    expect(() => {
      removeHubLocation(locationPath(), { kind: "pid", pid: LOCATION.pid })
    }).not.toThrow()
  })
})
