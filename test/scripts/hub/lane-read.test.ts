// レーンの読み方を、PATH の先頭に置いた偽の tw で見る。読めないこととレーンが無いことを分ける。

import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, test, vi } from "vitest"

import { readLanes } from "../../../scripts/hub/lane-read.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const dir = useTempDir("lane-read")

afterEach(() => {
  vi.unstubAllEnvs()
})

/** `output` を出して `exitCode` で終わる偽の tw を PATH の先頭に置く。 */
function fakeTw(output: string, exitCode: number): void {
  const bin = join(dir(), "bin")
  mkdirSync(bin)
  writeFileSync(join(bin, "tw"), `#!/bin/sh\nprintf '%b' '${output}'\nexit ${String(exitCode)}\n`)
  chmodSync(join(bin, "tw"), 0o755)
  vi.stubEnv("PATH", `${bin}:/usr/bin:/bin`)
}

describe("readLanes", () => {
  test("tw がこのリポジトリを知らない（MISSING を出して 6 で終わる）ならレーンは無い", () => {
    fakeTw("MISSING\\n", 6)

    expect(readLanes(dir())).toEqual([])
  })

  test("LANE の行を出して 0 で終わるとレーンを返す", () => {
    fakeTw("LANE\\t架空甲\\tACTIVE\\t/架空/wt\\t/架空/origin\\n", 0)

    expect(readLanes(dir())).toEqual([
      { task: "架空甲", state: "ACTIVE", worktree: "/架空/wt", origin: "/架空/origin" },
    ])
  })

  test("ほかの失敗は読めない（undefined）", () => {
    fakeTw("壊れた\\n", 1)

    expect(readLanes(dir())).toBeUndefined()
  })

  test("PATH に tw が無いならレーンは無い", () => {
    vi.stubEnv("PATH", join(dir(), "無い"))

    expect(readLanes(dir())).toEqual([])
  })
})
