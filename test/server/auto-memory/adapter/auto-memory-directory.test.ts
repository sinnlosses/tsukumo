import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { readAutoMemoryDirectory } from "../../../../src/server/auto-memory/adapter/auto-memory-directory.ts"

let root = ""

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "auto-memory-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("readAutoMemoryDirectory", () => {
  it("ディレクトリが無ければ missing", async () => {
    expect(await readAutoMemoryDirectory(join(root, "memory"))).toEqual({ kind: "missing" })
  })

  it("直下の通常のファイルの .md だけを読み、MEMORY.md は索引の本文に回す", async () => {
    const directory = join(root, "memory")
    const outside = join(root, "outside.md")
    await mkdir(join(directory, "sub.md"), { recursive: true })
    await writeFile(join(directory, "MEMORY.md"), "- [架空](fictional.md)")
    await writeFile(join(directory, "fictional.md"), "架空の記憶")
    await writeFile(join(directory, "notes.txt"), "架空のメモ")
    await writeFile(join(directory, "sub.md", "nested.md"), "下のディレクトリの記憶")
    await writeFile(outside, "保存先の外")
    await symlink(outside, join(directory, "linked.md"))
    const updatedAtSeconds = 1_788_220_800
    await utimes(join(directory, "fictional.md"), updatedAtSeconds, updatedAtSeconds)

    expect(await readAutoMemoryDirectory(directory)).toEqual({
      kind: "read",
      indexText: "- [架空](fictional.md)",
      files: [
        {
          fileName: "fictional.md",
          text: "架空の記憶",
          updatedAtEpochMilliseconds: updatedAtSeconds * 1000,
        },
      ],
    })
  })

  it("MEMORY.md が無ければ索引の本文を持たない", async () => {
    const directory = join(root, "memory")
    await mkdir(directory)

    expect(await readAutoMemoryDirectory(directory)).toEqual({ kind: "read", files: [] })
  })
})
