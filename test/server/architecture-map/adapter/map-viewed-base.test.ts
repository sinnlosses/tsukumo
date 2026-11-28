import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readViewedBase,
  writeViewedBase,
} from "../../../../src/server/architecture-map/adapter/map-viewed-base.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const root = useTempDir("map-viewed-base")

function basePath(): string {
  return join(root(), "architecture-map-viewed.json")
}

describe("地図を見終えた時点の記憶", () => {
  it("ファイルが無いときは none", () => {
    expect(readViewedBase("/work/a", basePath())).toEqual({ kind: "none" })
  })

  it("壊れたファイルは none", () => {
    writeFileSync(basePath(), "{not json")

    expect(readViewedBase("/work/a", basePath())).toEqual({ kind: "none" })
  })

  it("作業ディレクトリごとに書いて読み戻し、別の作業ディレクトリの組を消さない", () => {
    expect(writeViewedBase("/work/a", "aaa", basePath())).toBe(true)
    expect(writeViewedBase("/work/b", "bbb", basePath())).toBe(true)
    expect(writeViewedBase("/work/a", "aa2", basePath())).toBe(true)

    expect(readViewedBase("/work/a", basePath())).toEqual({ kind: "known", commit: "aa2" })
    expect(readViewedBase("/work/b", basePath())).toEqual({ kind: "known", commit: "bbb" })
    expect(readViewedBase("/work/c", basePath())).toEqual({ kind: "none" })
  })

  it("保存したファイルに入るのは版・作業ディレクトリ・コミットだけ", () => {
    writeViewedBase("/work/a", "aaa", basePath())

    expect(JSON.parse(readFileSync(basePath(), "utf8"))).toEqual({
      v: 1,
      entries: [{ cwd: "/work/a", commit: "aaa" }],
    })
  })
})
