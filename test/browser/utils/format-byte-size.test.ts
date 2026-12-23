import { describe, expect, it } from "vitest"

import { formatBytes } from "../../../src/browser/utils/format-byte-size.ts"

describe("formatBytes", () => {
  it.each([
    { name: "1024 未満は B のまま", bytes: 1023, text: "1023 B" },
    { name: "1024 から KB", bytes: 1024, text: "1 KB" },
    { name: "KB は整数に丸める", bytes: 12_600, text: "12 KB" },
    { name: "丸めて 1024 KB になる値は MB で書く", bytes: 1_048_575, text: "1.0 MB" },
    { name: "1048576 は MB", bytes: 1_048_576, text: "1.0 MB" },
    { name: "MB は小数1桁", bytes: 136_314_880, text: "130.0 MB" },
  ])("$name", ({ bytes, text }) => {
    expect(formatBytes(bytes)).toBe(text)
  })
})
