import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import { runCommandsInOrder } from "../../../../scripts/dev/lib/ordered-command.ts"
import type { ExclusionOptions } from "../../../../scripts/dev/lib/verification-lock.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const HOUR_MS = 60 * 60_000

function shortOptions(notices: string[]): ExclusionOptions {
  return { waitLimitMs: 50, staleMs: HOUR_MS, pollMs: 5, notify: (line) => notices.push(line) }
}

describe("runCommandsInOrder", () => {
  const tempDir = useTempDir("ordered-command")
  const directory = () => join(tempDir(), "verification-lock")

  const commands = [
    { args: ["token-limit"], exclusive: false },
    { args: ["typecheck"], exclusive: true },
    { args: ["lint"], exclusive: true },
  ]

  test("錠の要らないコマンドは錠の外で、錠の要るコマンドは錠の中で打ち、終わったら解放する", async () => {
    const ran: string[] = []

    const status = await runCommandsInOrder(
      commands,
      async (args) => {
        ran.push(`${args.join(" ")}（錠 ${String(existsSync(directory()))}）`)
        return 0
      },
      { directory: directory(), options: shortOptions([]) },
    )

    expect(status).toBe(0)
    expect(ran).toEqual(["token-limit（錠 false）", "typecheck（錠 true）", "lint（錠 true）"])
    expect(existsSync(directory())).toBe(false)
  })

  test("落ちたコマンドで止まってその終了コードを返し、錠を解放する", async () => {
    const ran: string[] = []

    const status = await runCommandsInOrder(
      commands,
      async (args) => {
        ran.push(args.join(" "))
        return args[0] === "typecheck" ? 2 : 0
      },
      { directory: directory(), options: shortOptions([]) },
    )

    expect(status).toBe(2)
    expect(ran).toEqual(["token-limit", "typecheck"])
    expect(existsSync(directory())).toBe(false)
  })

  test("錠を諦めたら錠の要るコマンドを打たず、理由を知らせて 1 を返す", async () => {
    mkdirSync(directory())
    const notices: string[] = []
    const ran: string[] = []

    const status = await runCommandsInOrder(
      commands,
      async (args) => {
        ran.push(args.join(" "))
        return 0
      },
      { directory: directory(), options: shortOptions(notices) },
    )

    expect(status).toBe(1)
    expect(ran).toEqual(["token-limit"])
    expect(notices.at(-1)).toContain(directory())
    expect(existsSync(directory())).toBe(true)
  })
})
