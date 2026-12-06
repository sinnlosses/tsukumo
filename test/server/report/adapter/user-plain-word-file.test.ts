import { appendFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { readUserPlainWords } from "../../../../src/server/report/adapter/user-plain-word-file.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("user-plain-word")

/** 保存先（本物の `~/.tsukumo/user-plain-words.jsonl` の代わり）。 */
function path(): string {
  return join(dir(), "user-plain-words.jsonl")
}

const line = (word: string): string =>
  `${JSON.stringify({ word, at: "2026-12-07T10:00:00+09:00" })}\n`

describe("readUserPlainWords", () => {
  it("ファイルが無ければ空", () => {
    expect(readUserPlainWords(path())).toEqual([])
  })

  it("読めない（ディレクトリの）ときは空", () => {
    mkdirSync(path())

    expect(readUserPlainWords(path())).toEqual([])
  })

  it("壊れた行と形の違う行だけを読み飛ばす", () => {
    writeFileSync(
      path(),
      [
        line("架空語彙"),
        "{壊れた行\n",
        `${JSON.stringify({ word: "仮名語" })}\n`,
        line("仮名語"),
      ].join(""),
    )

    expect(readUserPlainWords(path())).toEqual(["架空語彙", "仮名語"])
  })

  it("書き足した直後の呼び出しに反映される", () => {
    writeFileSync(path(), line("架空語彙"))
    expect(readUserPlainWords(path())).toEqual(["架空語彙"])

    appendFileSync(path(), line("仮名語"))

    expect(readUserPlainWords(path())).toEqual(["架空語彙", "仮名語"])
  })
})
