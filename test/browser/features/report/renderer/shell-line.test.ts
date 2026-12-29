import { describe, expect, it } from "vitest"

import {
  shellCommands,
  shellCommandText,
  shellLineKinds,
} from "../../../../../src/browser/features/report/renderer/shell-line.ts"

describe("shellLineKinds", () => {
  it("`$ ` で始まる行がコマンド、それ以外が出力", () => {
    expect(shellLineKinds("bash", "$ ls\na.txt\n$ pwd\n/tmp")).toEqual([
      "command",
      "output",
      "command",
      "output",
    ])
  })

  it.each(["bash", "sh", "zsh", "console", "shell"])("%s は shell", (language) => {
    expect(shellLineKinds(language, "$ ls")).toEqual(["command"])
  })

  it("shell でない言語は分けない", () => {
    expect(shellLineKinds("ts", "$ ls")).toBeUndefined()
  })

  it("`$ ` で始まる行が無い shell は分けない", () => {
    expect(shellLineKinds("bash", "ls -la\ncd /tmp")).toBeUndefined()
  })

  it("行末が `\\` のコマンドの次の行はコマンドの続き", () => {
    expect(shellLineKinds("bash", "$ pnpm run \\\n  check\nok")).toEqual([
      "command",
      "command",
      "output",
    ])
  })
})

describe("shellCommandText", () => {
  it("コマンドの行だけを `$ ` を外して連ねる", () => {
    const source = "$ pnpm run \\\n  check\nok\n$ pwd\n/tmp"
    const kinds = shellLineKinds("bash", source)
    expect(kinds === undefined ? "" : shellCommandText(source, kinds)).toBe(
      "pnpm run \\\n  check\npwd",
    )
  })
})

describe("shellCommands", () => {
  it("`$ ` のある塊は `$ ` の行から切り、続きの行をまとめ、出力を含めない", () => {
    expect(shellCommands("bash", "$ pnpm run \\\n  check\nok\n$ pwd\n/tmp")).toEqual([
      { firstLine: 1, lastLine: 2, text: "pnpm run \\\n  check" },
      { firstLine: 4, lastLine: 4, text: "pwd" },
    ])
  })

  it("`$ ` の無い塊は、空の行とコメントの行のほかを1つずつ切り、続きの行をまとめる", () => {
    expect(
      shellCommands("sh", "# 架空の準備\npnpm install\n\npnpm run \\\n  build \\\n  --watch"),
    ).toEqual([
      { firstLine: 2, lastLine: 2, text: "pnpm install" },
      { firstLine: 4, lastLine: 6, text: "pnpm run \\\n  build \\\n  --watch" },
    ])
  })

  it("shell でない言語は切らない", () => {
    expect(shellCommands("ts", "$ ls\npwd")).toEqual([])
  })
})
