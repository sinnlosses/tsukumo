import { chmodSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readOptionalBinaryFile,
  readOptionalFile,
  readTextFile,
} from "../../../../src/server/adapter/lib/optional-file.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("optional-file")

describe("readOptionalFile", () => {
  it("読めないファイルは undefined", () => {
    expect(readOptionalFile(join(dir(), "no-such-file.txt"))).toBeUndefined()
  })

  it("あるファイルは中身を読む", () => {
    const path = join(dir(), "content.txt")
    const content = "test content"
    writeFileSync(path, content)

    expect(readOptionalFile(path)).toBe(content)
  })
})

describe("readTextFile", () => {
  it("無いファイルは absent", () => {
    expect(readTextFile(join(dir(), "no-such-file.txt"))).toEqual({ kind: "absent" })
  })

  it("あるのに読めないファイルは unreadable", () => {
    const path = join(dir(), "locked.txt")
    writeFileSync(path, "test content")
    chmodSync(path, 0o000)

    expect(readTextFile(path)).toEqual({ kind: "unreadable" })
    expect(readTextFile(dir())).toEqual({ kind: "unreadable" })
  })

  it("あるファイルは中身を読む", () => {
    const path = join(dir(), "content.txt")
    writeFileSync(path, "test content")

    expect(readTextFile(path)).toEqual({ kind: "read", content: "test content" })
  })
})

describe("readOptionalBinaryFile", () => {
  it("読めないファイルは undefined", () => {
    expect(readOptionalBinaryFile(join(dir(), "no-such-file.bin"))).toBeUndefined()
  })

  it("あるファイルは Buffer で読む", () => {
    const path = join(dir(), "binary.bin")
    const content = Buffer.from([0x48, 0x65, 0x6c, 0x6c, 0x6f])
    writeFileSync(path, content)

    expect(readOptionalBinaryFile(path)).toEqual(content)
  })
})
