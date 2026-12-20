import { existsSync, mkdirSync, utimesSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"
import { setImmediate } from "node:timers/promises"

import { describe, expect, test, vi } from "vitest"

import {
  type ExclusionOptions,
  occupyExclusion,
  runWavesExclusively,
  verificationLockDirectory,
} from "../../../../scripts/dev/lib/verification-lock.ts"
import { readGitCommonDirectory } from "../../../../scripts/shared/git-query.ts"
import { REPOSITORY_ROOT } from "../../../../scripts/shared/repository-root.ts"
import { runSubprocess } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const HOUR_MS = 60 * 60_000

const LIBRARY_PATH = join(REPOSITORY_ROOT, "scripts/dev/lib/verification-lock.ts")

function shortOptions(notices: string[]): ExclusionOptions {
  return { waitLimitMs: 50, staleMs: HOUR_MS, pollMs: 5, notify: (line) => notices.push(line) }
}

describe("verificationLockDirectory", () => {
  test("共有の git dir の verification-lock を返す", () => {
    expect(verificationLockDirectory(REPOSITORY_ROOT)).toBe(
      join(readGitCommonDirectory(REPOSITORY_ROOT), "verification-lock"),
    )
  })
})

describe("occupyExclusion", () => {
  const tempDir = useTempDir("verification-lock")
  const directory = () => join(tempDir(), "verification-lock")

  test("占有すると排他制御ディレクトリができ、解放すると消える", async () => {
    const result = await occupyExclusion(directory(), shortOptions([]))

    expect(result.kind).toBe("occupied")
    expect(existsSync(directory())).toBe(true)
    if (result.kind === "occupied") {
      result.release()
    }
    expect(existsSync(directory())).toBe(false)
  })

  test("2回目の解放は、そのあと別の1本が占有したディレクトリを消さない", async () => {
    const first = await occupyExclusion(directory(), shortOptions([]))
    if (first.kind !== "occupied") {
      throw new Error("占有できなかった")
    }
    first.release()
    const second = await occupyExclusion(directory(), shortOptions([]))

    first.release()

    expect(second.kind).toBe("occupied")
    expect(existsSync(directory())).toBe(true)
  })

  test("新しい排他制御ディレクトリがある間は待ち、上限で諦めてディレクトリを消さない", async () => {
    mkdirSync(directory())
    const notices: string[] = []

    const result = await occupyExclusion(directory(), shortOptions(notices))

    expect(result.kind).toBe("timed-out")
    expect(notices).toEqual([expect.stringContaining("ほかの検証が終わるのを待っている")])
    expect(existsSync(directory())).toBe(true)
  })

  test("古さの閾値より古い排他制御ディレクトリは消して占有する", async () => {
    mkdirSync(directory())
    const twoHoursAgoSeconds = (Temporal.Now.instant().epochMilliseconds - 2 * HOUR_MS) / 1000
    utimesSync(directory(), twoHoursAgoSeconds, twoHoursAgoSeconds)

    const result = await occupyExclusion(directory(), shortOptions([]))

    expect(result.kind).toBe("occupied")
  })
})

describe("runWavesExclusively", () => {
  const tempDir = useTempDir("run-waves-exclusively")
  const directory = () => join(tempDir(), "verification-lock")

  test("組の中は段を1つずつ起こし、段ごとに結果を返し、最後の段のあとで解放する", async () => {
    const events: string[] = []
    const firstGate = Promise.withResolvers<void>()
    const secondGate = Promise.withResolvers<void>()
    const secondStarted = Promise.withResolvers<void>()

    const [[results] = []] = runWavesExclusively(directory(), shortOptions([]), [
      [
        [
          {
            run: async () => {
              events.push(`1段目が始まった（錠 ${String(existsSync(directory()))}）`)
              await firstGate.promise
              events.push("1段目が終わった")
              return "1段目"
            },
            timedOut: () => "諦めた",
          },
          {
            run: async () => {
              events.push(`2段目が始まった（錠 ${String(existsSync(directory()))}）`)
              secondStarted.resolve()
              await secondGate.promise
              return "2段目"
            },
            timedOut: () => "諦めた",
          },
        ],
      ],
    ])

    await vi.waitFor(() => expect(events).toEqual(["1段目が始まった（錠 true）"]))
    firstGate.resolve()
    await expect(results?.[0]).resolves.toBe("1段目")
    await secondStarted.promise
    expect(events).toEqual([
      "1段目が始まった（錠 true）",
      "1段目が終わった",
      "2段目が始まった（錠 true）",
    ])
    secondGate.resolve()
    await expect(results?.[1]).resolves.toBe("2段目")
    await vi.waitFor(() => expect(existsSync(directory())).toBe(false))
  })

  test("波の中の組どうしは同時に走り、全部の組が決まってから解放する", async () => {
    const slowGate = Promise.withResolvers<void>()
    const slowStarted = Promise.withResolvers<void>()

    const [[slow, fast] = []] = runWavesExclusively(directory(), shortOptions([]), [
      [
        [
          {
            run: async () => {
              slowStarted.resolve()
              await slowGate.promise
              return "遅い組"
            },
            timedOut: () => "諦めた",
          },
        ],
        [{ run: async () => "速い組", timedOut: () => "諦めた" }],
      ],
    ])

    await slowStarted.promise
    await expect(fast?.[0]).resolves.toBe("速い組")
    expect(existsSync(directory())).toBe(true)
    slowGate.resolve()
    await expect(slow?.[0]).resolves.toBe("遅い組")
    await vi.waitFor(() => expect(existsSync(directory())).toBe(false))
  })

  test("2つ目の波は1つ目の波の段が全部決まるまで（reject を含む）起きず、同じ占有の中で走る", async () => {
    const events: string[] = []
    const failingGate = Promise.withResolvers<void>()
    const slowGate = Promise.withResolvers<void>()
    const notices: string[] = []

    const [[failing, slow] = [], [heavy] = []] = runWavesExclusively(
      directory(),
      shortOptions(notices),
      [
        [
          [
            {
              run: async () => {
                await failingGate.promise
                throw new Error("型の組が落ちた")
              },
              timedOut: () => "諦めた",
            },
          ],
          [
            {
              run: async () => {
                await slowGate.promise
                return "遅い組"
              },
              timedOut: () => "諦めた",
            },
          ],
        ],
        [
          [
            {
              run: async () => {
                events.push(`2つ目の波が始まった（錠 ${String(existsSync(directory()))}）`)
                return "重い段"
              },
              timedOut: () => "諦めた",
            },
          ],
        ],
      ],
    )

    failingGate.resolve()
    await expect(failing?.[0]).rejects.toThrow("型の組が落ちた")
    await setImmediate()
    expect(events).toEqual([])
    slowGate.resolve()
    await expect(slow?.[0]).resolves.toBe("遅い組")
    await expect(heavy?.[0]).resolves.toBe("重い段")
    expect(events).toEqual(["2つ目の波が始まった（錠 true）"])
    expect(notices).toEqual([])
    await vi.waitFor(() => expect(existsSync(directory())).toBe(false))
  })

  test("呼んだ側が1つ目の波の結果に付けた後続は、2つ目の波の段が起きる前に走る", async () => {
    const events: string[] = []

    const [[[first] = []] = [], [[second] = []] = []] = runWavesExclusively(
      directory(),
      shortOptions([]),
      [
        [[{ run: async () => "1つ目の波", timedOut: () => "諦めた" }]],
        [
          [
            {
              run: async () => {
                events.push("2つ目の波が始まった")
                return "2つ目の波"
              },
              timedOut: () => "諦めた",
            },
          ],
        ],
      ],
    )
    const followed = (async () => {
      await first
      events.push("呼んだ側の後続")
    })()

    await followed
    await second
    expect(events).toEqual(["呼んだ側の後続", "2つ目の波が始まった"])
  })

  test("新しい錠があると段を1つも起こさず、全部の波の全段が諦めの値になり、錠を消さない", async () => {
    mkdirSync(directory())
    const notices: string[] = []
    const ran: string[] = []
    const step = (name: string) => ({
      run: async () => {
        ran.push(name)
        return name
      },
      timedOut: (message: string) => message,
    })

    const waves = runWavesExclusively(directory(), shortOptions(notices), [
      [[step("型の1段目"), step("型の2段目")]],
      [[step("単体")], [step("E2E")]],
    ])

    expect(await Promise.all(waves.flat(2))).toEqual([
      expect.stringContaining(directory()),
      expect.stringContaining(directory()),
      expect.stringContaining(directory()),
      expect.stringContaining(directory()),
    ])
    expect(ran).toEqual([])
    expect(notices).toHaveLength(1)
    expect(existsSync(directory())).toBe(true)
  })

  test("最後の波の段が reject しても解放する", async () => {
    const [, [results] = []] = runWavesExclusively(directory(), shortOptions([]), [
      [[{ run: async () => "1つ目の波", timedOut: () => "諦めた" }]],
      [[{ run: () => Promise.reject(new Error("2つ目の波が落ちた")), timedOut: () => "諦めた" }]],
    ])

    await expect(results?.[0]).rejects.toThrow("2つ目の波が落ちた")
    await vi.waitFor(() => expect(existsSync(directory())).toBe(false))
  })

  test("段の途中で持ち主が process.exit すると錠が消える", async () => {
    const script = `
      import { existsSync } from "node:fs"
      import { runWavesExclusively } from ${JSON.stringify(LIBRARY_PATH)}
      const directory = ${JSON.stringify(directory())}
      const options = { waitLimitMs: 50, staleMs: ${String(HOUR_MS)}, pollMs: 5, notify: () => {} }
      runWavesExclusively(directory, options, [[[{
        run: () => process.stdout.write(String(existsSync(directory)), () => process.exit(0)),
        timedOut: () => process.exit(1),
      }]]])
    `

    const result = await runSubprocess(process.execPath, ["--input-type=module", "-e", script])

    expect(result).toMatchObject({ exitCode: 0, stdout: "true" })
    expect(existsSync(directory())).toBe(false)
  })
})
