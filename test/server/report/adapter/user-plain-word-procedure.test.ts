import { appendFileSync, existsSync } from "node:fs"
import { join } from "node:path"

import { createRouterClient, ORPCError } from "@orpc/server"
import { isPlainObject } from "remeda"
import { describe, expect, it } from "vitest"

import { registerUserPlainWord } from "../../../../src/server/report/adapter/user-plain-word-file.ts"
import { userPlainWordProcedure } from "../../../../src/server/report/adapter/user-plain-word-procedure.ts"
import { FRAME_ERROR_REASON } from "../../../../src/shared/frame-error-reason.ts"
import { keysOf, readJsonLines } from "../../../fixture/jsonl.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

// 語はすべて架空。保存先は一時ディレクトリ。

const dir = useTempDir("user-plain-word-procedure")

function path(): string {
  return join(dir(), "user-plain-words.jsonl")
}

function setUp(storePath: string = path()) {
  return createRouterClient(
    userPlainWordProcedure({
      now: () => Temporal.Instant.from("2026-12-07T01:02:03Z").epochMilliseconds,
      register: (word, at) => registerUserPlainWord(storePath, word, at),
    }),
  )
}

async function refusalOf(pending: Promise<unknown>): Promise<unknown> {
  try {
    await pending
  } catch (error) {
    if (error instanceof ORPCError && error.code === "REFUSED" && isPlainObject(error.data)) {
      return error.data["reason"]
    }
    throw error
  }
  return "受け付けた"
}

describe("userPlainWord の手続き", () => {
  it("語を登録し、保存の行は語と登録の日時の2つの鍵だけを持つ", async () => {
    const client = setUp()

    expect(await client.register({ word: "架空語彙" })).toEqual({ outcome: "registered" })
    const lines = readJsonLines(path())
    expect(lines).toEqual([
      {
        word: "架空語彙",
        at: expect.stringMatching(/^2026-12-0\dT\d{2}:\d{2}:03[+-]\d{2}:\d{2}$/),
      },
    ])
    expect(lines.map(keysOf)).toEqual([["word", "at"]])
  })

  it("同じ語の再登録は重複と答え、行を足さない", async () => {
    const client = setUp()
    await client.register({ word: "架空語彙" })

    expect(await client.register({ word: "架空語彙" })).toEqual({ outcome: "duplicate" })
    expect(readJsonLines(path())).toHaveLength(1)
  })

  it.each([
    ["21字", "架".repeat(21)],
    ["空白入り", "架空 語彙"],
    ["改行入り", "架空\n語彙"],
  ])("%sの語は断り、保存先に書かない", async (_name, word) => {
    expect(await refusalOf(setUp().register({ word }))).toBe(
      FRAME_ERROR_REASON.userPlainWordInvalid,
    )
    expect(existsSync(path())).toBe(false)
  })

  it("上限に達していれば、まだ無い語を断る", async () => {
    appendFileSync(
      path(),
      Array.from(
        { length: 200 },
        (_, index) => `${JSON.stringify({ word: `架空語${String(index)}`, at: "x" })}\n`,
      ).join(""),
    )

    expect(await refusalOf(setUp().register({ word: "架空語彙" }))).toBe(
      FRAME_ERROR_REASON.userPlainWordLimit,
    )
    expect(readJsonLines(path())).toHaveLength(200)
  })

  it("保存先に書けなければ断る", async () => {
    const unwritable = join(dir(), "user-plain-words.jsonl", "nested.jsonl")
    appendFileSync(path(), "")

    expect(await refusalOf(setUp(unwritable).register({ word: "架空語彙" }))).toBe(
      FRAME_ERROR_REASON.userPlainWordWriteFailed,
    )
  })
})
