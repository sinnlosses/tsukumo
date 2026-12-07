// 変えたファイルのパスを本文に文字列で含むテストの列挙を検証する。

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { describe, expect, test } from "vitest"

import { listPathLiteralTests } from "../../../../scripts/dev/lib/path-literal-test.ts"

describe("listPathLiteralTests", () => {
  test("変えたファイルを名指すテストだけを返し、変えたファイルに挙がるテストは返さない", () => {
    const root = mkdtempSync(join(tmpdir(), "path-literal-test-"))
    try {
      for (const [path, body] of [
        ["src/a.css", ""],
        ["test/nested/reads.test.ts", 'readFileSync(new URL("../../src/a.css", import.meta.url))'],
        ["test/unrelated.test.ts", 'readFileSync(new URL("../src/b.css", import.meta.url))'],
        ["test/changed.test.ts", 'readFileSync(new URL("../src/a.css", import.meta.url))'],
      ] as const) {
        mkdirSync(dirname(join(root, path)), { recursive: true })
        writeFileSync(join(root, path), body)
      }
      expect(listPathLiteralTests(root, ["src/a.css", "test/changed.test.ts"])).toEqual([
        "test/nested/reads.test.ts",
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
