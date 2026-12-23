import process from "node:process"

import { describe, expect, test, vi } from "vitest"

import { readDays } from "../../../scripts/hook/lib/read-period.ts"
import { parseDaysOption } from "../../../scripts/shared/days-option.ts"

const BROKEN_ARGS = [["--foo"], ["--days", "0"], ["--days", "-1"], ["--days", "abc"], ["--days"]]

describe("parseDaysOption", () => {
  test("--days が無ければ渡した既定の日数", () => {
    expect(parseDaysOption([], 28)).toBe(28)
    expect(parseDaysOption([], 30)).toBe(30)
  })

  test("--days <n> の正の整数を読む", () => {
    expect(parseDaysOption(["--days", "14"], 28)).toBe(14)
  })

  test.each(BROKEN_ARGS)("%j は崩れた引数として invalid に畳む", (...args) => {
    expect(parseDaysOption(args, 28)).toBe("invalid")
  })
})

describe("readDays", () => {
  test("--days が無ければ渡した既定の日数、あればその値", () => {
    expect(readDays([], 30)).toBe(30)
    expect(readDays(["--days", "14"], 30)).toBe(14)
  })

  test("崩れた引数は stderr に1行を出して終了コード 1 で止める", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true)
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("process.exit")
    })

    expect(() => readDays(["--days", "x"], 30)).toThrow("process.exit")

    expect(exit).toHaveBeenCalledWith(1)
    expect(stderr).toHaveBeenCalledWith("--days には正の整数を渡す\n")
  })
})
