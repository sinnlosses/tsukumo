import { existsSync, mkdirSync, statSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { hubLogDirName } from "../../../scripts/hub/hub-launch.ts"
import { prepareHubLogDir } from "../../../scripts/hub/hub-log.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const home = useTempDir("hub-log")

beforeEach(() => {
  vi.stubEnv("TSUKUMO_HOME", home())
})

afterEach(() => {
  vi.unstubAllEnvs()
})

/** `root` に、期限を過ぎた名前と期限内の名前のディレクトリを1つずつ置く。 */
function placeLogDirs(root: string): { readonly expired: string; readonly kept: string } {
  const now = Temporal.Now.plainDateTimeISO()
  const expired = join(root, hubLogDirName(now.subtract({ days: 8 }), 41))
  const kept = join(root, hubLogDirName(now.subtract({ days: 1 }), 42))
  mkdirSync(expired, { recursive: true })
  mkdirSync(kept, { recursive: true })
  return { expired, kept }
}

describe("prepareHubLogDir", () => {
  test("hub-log と旧名の grid-log の両方で期限を過ぎたものだけを消し、今回のディレクトリを作る", () => {
    const current = placeLogDirs(join(home(), "hub-log"))
    const legacy = placeLogDirs(join(home(), "grid-log"))

    const dir = prepareHubLogDir()

    expect([current.expired, legacy.expired].filter((path) => existsSync(path))).toEqual([])
    expect([current.kept, legacy.kept].filter((path) => existsSync(path))).toEqual([
      current.kept,
      legacy.kept,
    ])
    expect(dir.startsWith(join(home(), "hub-log"))).toBe(true)
    expect(dir.endsWith(`-${String(process.pid)}`)).toBe(true)
    expect(statSync(dir).mode & 0o777).toBe(0o700)
  })

  test("grid-log が無いホームでは失敗せず、作らない", () => {
    const dir = prepareHubLogDir()

    expect(existsSync(dir)).toBe(true)
    expect(existsSync(join(home(), "grid-log"))).toBe(false)
  })
})
