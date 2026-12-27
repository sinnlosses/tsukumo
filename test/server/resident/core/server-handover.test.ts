import { describe, expect, it } from "vitest"

import {
  createSuccessorInbox,
  type PredecessorMessage,
} from "../../../../src/server/resident/core/handover-message.ts"
import { createServerHandover } from "../../../../src/server/resident/core/server-handover.ts"

type Build = Parameters<typeof createServerHandover>[0]["refreshBundle"]

const LISTENER = "架空のハンドル"

/** 後継の代役を起動する、動いているサーバ。`reply` は、届いた文に後継が返すもの。 */
function start({
  refreshBundle = () => Promise.resolve({ kind: "ok" }),
  reply = answersInOrder,
}: {
  readonly refreshBundle?: Build
  readonly reply?: (
    say: (message: unknown) => void,
    received: "launch" | PredecessorMessage,
  ) => void
} = {}) {
  const calls: string[] = []
  const deadlines: AbortController[] = []
  const server = { stopping: false }
  const successors: ReturnType<typeof createSuccessorInbox>[] = []
  const handover = createServerHandover<string>({
    refreshBundle: () => {
      calls.push("組み立て")
      return refreshBundle()
    },
    launch: () => {
      calls.push("起動")
      const inbox = createSuccessorInbox()
      successors.push(inbox)
      const receive = (received: "launch" | PredecessorMessage): void => {
        queueMicrotask(() => {
          reply(inbox.deliver, received)
        })
      }
      receive("launch")
      return {
        logPath: "/架空/server.log",
        next: inbox.next,
        send: (message, listener) => {
          calls.push([message.kind, listener].filter((part) => part !== undefined).join(" "))
          receive(message)
        },
        kill: () => {
          calls.push("後継を止める")
          inbox.close("止めた")
          return Promise.resolve()
        },
      }
    },
    seal: {
      seal: () => {
        calls.push("封じる")
        return Promise.resolve()
      },
      unseal: () => {
        calls.push("封を解く")
      },
    },
    startSaving: () => {
      calls.push("保存を始める")
      return () => {
        calls.push("保存を止める")
      }
    },
    deadlineAfter: () => {
      const deadline = new AbortController()
      deadlines.push(deadline)
      return deadline.signal
    },
  })
  const restart = () =>
    handover.restart({
      token: "架空のトークン",
      listener: LISTENER,
      closeView: () => {
        calls.push("ビューを閉じる")
      },
      beginShutdown: () => {
        calls.push("終了を始める")
      },
      isStopping: () => server.stopping,
    })
  return { calls, deadlines, handover, restart, server, successors }
}

function answersInOrder(
  say: (message: unknown) => void,
  received: "launch" | PredecessorMessage,
): void {
  if (received === "launch") {
    say({ kind: "prepared" })
  } else {
    say({ kind: received.kind === "adopt" ? "accepting" : "listening" })
  }
}

const UNTIL_SEALED = ["保存を始める", "組み立て", "起動", "封じる", "保存を止める", "adopt"]

describe("createServerHandover", () => {
  it("後継が「待ち受けた」と返してから、ビューを閉じて終了を始め、答えは返さない", async () => {
    const { calls, restart } = start()
    let answered = false

    void restart().then(() => {
      answered = true
    })

    await expect.poll(() => calls.at(-1)).toBe("終了を始める")
    expect(calls).toEqual([
      ...UNTIL_SEALED,
      `listener ${LISTENER}`,
      "ビューを閉じる",
      "終了を始める",
    ])
    expect(answered).toBe(false)
    expect(await restart()).toMatchObject({ reason: expect.stringContaining("もう起こし直して") })
  })

  it("ハンドルを渡すのは、後継が「受け取れる」と返したあと", async () => {
    const { calls, restart, successors } = start({
      reply: (say, received) => {
        if (received === "launch") {
          say({ kind: "prepared" })
        }
      },
    })
    void restart()
    await expect.poll(() => calls).toEqual(UNTIL_SEALED)

    successors[0]?.deliver({ kind: "accepting" })

    await expect.poll(() => calls.at(-1)).toBe(`listener ${LISTENER}`)
  })

  it("組み立てに失敗したら後継を起動せず、理由を返してもう一度受ける", async () => {
    const { calls, restart } = start({
      refreshBundle: () => Promise.resolve({ kind: "failed", reason: "架空の構文エラー" }),
    })

    expect((await restart()).reason).toContain("架空の構文エラー")
    await restart()

    expect(calls).toEqual(["保存を始める", "組み立て", "組み立て"])
  })

  it.each([
    ["すぐに終わる", (inbox) => inbox.close("新しいサーバが途中で終わった"), "途中で終わった"],
    ["読めない文を返す", (inbox) => inbox.deliver({ kind: "架空" }), "読めない文"],
    ["順に合わない文を返す", (inbox) => inbox.deliver({ kind: "listening" }), "順に合わない"],
    [
      "起動の失敗を返す",
      (inbox) => inbox.deliver({ kind: "failed", reason: "架空の前提の不足" }),
      "架空の前提の不足",
    ],
    ["時間切れになる", (_inbox, expire) => expire(), "時間のうちに"],
  ] satisfies [
    string,
    (inbox: ReturnType<typeof createSuccessorInbox>, expire: () => void) => void,
    string,
  ][])(
    "後継が%sと、待ち受けも所在も手放さず、封じたあとなら保存と受け付けを戻す",
    async (_name, breakDown, reason) => {
      for (const stage of ["準備中", "封じたあと"] as const) {
        const { calls, deadlines, restart, successors } = start({
          reply: (say, received) => {
            if (received === "launch" && stage === "封じたあと") {
              say({ kind: "prepared" })
            }
          },
        })
        const before = stage === "準備中" ? UNTIL_SEALED.slice(0, 3) : UNTIL_SEALED
        const failure = restart()
        await expect.poll(() => calls).toEqual(before)
        await expect.poll(() => deadlines.length).toBe(stage === "準備中" ? 1 : 2)
        const [inbox] = successors
        if (inbox === undefined) {
          throw new Error("後継を起動していない")
        }

        breakDown(inbox, () => deadlines.at(-1)?.abort())

        const { reason: told } = await failure
        expect(told).toContain(reason)
        expect(told).toContain("/架空/server.log")
        expect(told).not.toContain("架空のトークン")
        expect(calls.slice(before.length)).toEqual(
          stage === "準備中"
            ? ["後継を止める"]
            : ["後継を止める", "保存を止める", "保存を始める", "封を解く"],
        )
      }
    },
  )

  it("待ち受けたと返ったときにサーバの終了が始まっていれば、確定せずに後継を止め、保存を始め直さない", async () => {
    const { calls, restart, server } = start({
      reply: (say, received) => {
        if (received !== "launch" && received.kind === "listener") {
          server.stopping = true
        }
        answersInOrder(say, received)
      },
    })

    await restart()

    expect(calls).toEqual([...UNTIL_SEALED, `listener ${LISTENER}`, "後継を止める"])
  })

  it("サーバの終了を始めると、起動した後継をすぐに止める", async () => {
    const { calls, handover, restart, server } = start({ reply: () => {} })
    const failure = restart()
    await expect.poll(() => calls.at(-1)).toBe("起動")

    server.stopping = true
    handover.stop()

    await failure
    expect(calls.slice(3)).toEqual(["後継を止める", "保存を止める", "後継を止める"])
  })
})
