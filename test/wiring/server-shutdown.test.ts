import process from "node:process"

import { describe, expect, it, vi } from "vitest"

import { createSessionRegistry } from "../../src/server/session/core/session-registry.ts"
import { createServerShutdown } from "../../src/wiring/server-shutdown.ts"

type Closing = () => Promise<void>

/** セッションの閉じ方を渡して組んだサーバ。`exited` はプロセスが終わる代わりに解決する。 */
async function start(closings: readonly Closing[]) {
  const calls: string[] = []
  const exited = Promise.withResolvers<void>()
  const withoutExiting = vi.fn<typeof process.exit>()
  vi.spyOn(process, "exit").mockImplementation((code) => {
    calls.push(`exit ${String(code)}`)
    exited.resolve()
    return withoutExiting(code)
  })
  const sessions = createSessionRegistry<{ readonly manager: { readonly close: Closing } }>()
  for (const close of closings) {
    await sessions.add((slot) =>
      Promise.resolve({
        manager: {
          close: async () => {
            await close()
            calls.push(`closed ${String(slot)}`)
          },
        },
      }),
    )
  }
  const shutdown = createServerShutdown({
    startup: {
      sessions,
      worktree: {
        stopCommands: () => {
          calls.push("stop commands")
        },
      },
      usageLogs: {
        closeAll: () => {
          calls.push("close logs")
          return Promise.resolve()
        },
      },
    },
    place: {
      withdraw: () => {
        calls.push("withdraw")
      },
    },
    stopSavingRegistry: () => {
      calls.push("stop saving registry")
    },
  })
  return { calls, exited: exited.promise, sessions, shutdown }
}

const CLOSES_SLOWLY: Closing = () => new Promise((resolve) => setTimeout(resolve, 20))

describe("createServerShutdown", () => {
  it("レジストリの保存を止めて所在を消し、全件を閉じ終えてから記録とビューを閉じて、最初の終了コードで1回だけ終わる", async () => {
    const { calls, exited, sessions, shutdown } = await start([CLOSES_SLOWLY, CLOSES_SLOWLY])
    shutdown.closeViewAtEnd(() => {
      calls.push("close view")
      return Promise.resolve()
    })
    expect(shutdown.isStopping()).toBe(false)

    shutdown.begin(0)
    shutdown.begin(1)

    // 頼んだ側に答えるまで、何も始めない。
    expect(shutdown.isStopping()).toBe(true)
    expect(calls).toEqual([])
    await exited
    expect(calls).toEqual([
      "stop saving registry",
      "withdraw",
      "stop commands",
      "closed 1",
      "closed 2",
      "close logs",
      "close view",
      "exit 0",
    ])
    // 外すと、開いているタブが会話の画面を失う。
    expect(sessions.entries()).toHaveLength(2)
  })

  it("閉じ終わらない件と閉じるのに失敗した件があっても、上限まで待って終わる", async () => {
    vi.useFakeTimers()
    const { calls, exited, shutdown } = await start([
      () => new Promise(() => {}),
      () => Promise.reject(new Error("架空の閉じ損ね")),
    ])

    shutdown.begin(0)
    await vi.advanceTimersByTimeAsync(1_900)
    expect(calls).toEqual(["stop saving registry", "withdraw", "stop commands"])
    await vi.advanceTimersByTimeAsync(200)

    await exited
    expect(calls).toEqual([
      "stop saving registry",
      "withdraw",
      "stop commands",
      "close logs",
      "exit 0",
    ])
    vi.useRealTimers()
  })
})
