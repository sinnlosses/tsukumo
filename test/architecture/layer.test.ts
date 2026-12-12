import { describe, expect, it } from "vitest"

import { importSpecifiers } from "./source-file.ts"

// 層のエッジは `.dependency-cruiser.cjs` が見る。ここは import のエッジでない層の制約を `vite` の `parseSync` の構文木と
// node:fs で落とす。

describe("import の拾い方", () => {
  it("構文エラーのある本文は throw する", () => {
    expect(() => importSpecifiers("const = (")).toThrow("source.ts を読めない")
  })
})
