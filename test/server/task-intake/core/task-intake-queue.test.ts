import { describe, expect, it, vi } from "vitest"

import {
  createTaskIntakeQueue,
  type IntakeDraft,
  type IntakeDraftResult,
  type IntakeJob,
  type IntakeRegistrationResult,
  type TaskIntakeQueue,
} from "../../../../src/server/task-intake/core/task-intake-queue.ts"
import type { TaskIntakeState } from "../../../../src/shared/task-intake/task-intake.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { checkedTaskIntakeRequestId } from "../../../fixture/task-intake.ts"

const SLOT = checkedSessionSlot(1)
const HOME = "/架空の本体"
const DRAFT: IntakeDraft = {
  title: "架空の題",
  purpose: "架空の目的",
  difficulty: "sonnet",
  loopable: "Y",
  reaction: { text: "架空の一言", expression: "default" },
}
const WRITTEN = { kind: "written", draft: DRAFT } as const satisfies IntakeDraftResult
const REGISTERED = { kind: "registered" } as const satisfies IntakeRegistrationResult
const TIMED_OUT = {
  kind: "failed",
  reason: "timed-out",
} as const satisfies IntakeRegistrationResult

/** 外の呼び出しを架空にしたキュー。`calls` は呼んだ順。 */
function start(
  options: {
    readonly writeDraft?: (job: IntakeJob) => Promise<IntakeDraftResult>
    readonly registrations?: readonly IntakeRegistrationResult[]
    readonly found?: boolean
  } = {},
) {
  const calls: string[] = []
  const reactions: string[] = []
  const registrations = [...(options.registrations ?? [])]
  let issued = 0
  const queue = createTaskIntakeQueue({
    now: () => 100,
    newId: () => checkedTaskIntakeRequestId(`架空-${String(++issued)}`),
    writeDraft: (job) => {
      calls.push(`draft ${job.text}`)
      return options.writeDraft?.(job) ?? Promise.resolve(WRITTEN)
    },
    register: (job) => {
      calls.push(`register ${job.text}`)
      return Promise.resolve(registrations.shift() ?? REGISTERED)
    },
    findRegistered: (job) => {
      calls.push(`find ${job.text}`)
      return Promise.resolve(options.found ?? false)
    },
    prepareReaction: () => (line) => {
      reactions.push(line.text)
    },
  })
  queue.setWorkplaces([{ home: HOME, homeName: "架空", slots: [SLOT], publishesToIssue: false }])
  const states: TaskIntakeState[] = []
  queue.subscribe((state) => states.push(state))
  return { queue, calls, reactions, latest: () => states.at(-1)?.requests ?? [] }
}

function submit(queue: TaskIntakeQueue, text: string) {
  return queue.submit({ text, workplace: { home: HOME }, voiceSlot: SLOT })
}

describe("受付キュー", () => {
  it("受理の順に1件ずつ、原稿の作成から登録まで進めて除去する", async () => {
    const first = Promise.withResolvers<IntakeDraftResult>()
    const { queue, calls, reactions, latest } = start({
      writeDraft: (job) => (job.text === "甲" ? first.promise : Promise.resolve(WRITTEN)),
    })

    expect(submit(queue, "甲")).toEqual({ kind: "ok" })
    submit(queue, "乙")

    expect(calls).toEqual(["draft 甲"])
    first.resolve(WRITTEN)
    await vi.waitFor(() => {
      expect(latest()).toEqual([])
    })
    expect(calls).toEqual(["draft 甲", "register 甲", "draft 乙", "register 乙"])
    expect(reactions).toEqual(["架空の一言", "架空の一言"])
  })

  it("失敗した依頼は理由と本文つきで残り、一言は流れない", async () => {
    const { queue, reactions, latest } = start({
      writeDraft: () => Promise.reject(new Error("架空の失敗")),
    })

    submit(queue, "甲")

    await vi.waitFor(() => {
      expect(latest()).toMatchObject([
        { text: "甲", progress: { kind: "failed", reason: "not-written" } },
      ])
    })
    expect(reactions).toEqual([])
    expect(queue.workingCount()).toBe(0)
  })

  it("処理中の件数は、順番待ちを含み、失敗した依頼を除く", () => {
    const { queue } = start({
      writeDraft: () => Promise.withResolvers<IntakeDraftResult>().promise,
    })

    submit(queue, "甲")
    submit(queue, "乙")

    expect(queue.workingCount()).toBe(2)
  })

  it("時間切れでも照合で見つかれば、登録できたものとして除去する", async () => {
    const { queue, reactions, latest } = start({ registrations: [TIMED_OUT], found: true })

    submit(queue, "甲")

    await vi.waitFor(() => {
      expect(reactions).toEqual(["架空の一言"])
    })
    expect(latest()).toEqual([])
  })

  it("再試行は先に照合し、見つからなければ原稿の作成からやり直す", async () => {
    const { queue, calls, latest } = start({ registrations: [TIMED_OUT] })
    submit(queue, "甲")
    await vi.waitFor(() => {
      expect(latest()).toMatchObject([{ progress: { kind: "failed", reason: "timed-out" } }])
    })
    calls.length = 0

    expect(queue.retry(checkedTaskIntakeRequestId("架空-1"))).toEqual({ kind: "ok" })

    await vi.waitFor(() => {
      expect(latest()).toEqual([])
    })
    expect(calls).toEqual(["find 甲", "draft 甲", "register 甲"])
  })

  it("再試行の照合で見つかれば、登録せずに除去して一言を流す", async () => {
    const options = { registrations: [TIMED_OUT], found: false }
    const { queue, calls, reactions, latest } = start(options)
    submit(queue, "甲")
    await vi.waitFor(() => {
      expect(latest()).toMatchObject([{ progress: { kind: "failed" } }])
    })
    calls.length = 0
    options.found = true

    queue.retry(checkedTaskIntakeRequestId("架空-1"))

    await vi.waitFor(() => {
      expect(latest()).toEqual([])
    })
    expect(calls).toEqual(["find 甲"])
    expect(reactions).toEqual(["架空の一言"])
  })

  it("破棄した依頼は除去する。失敗していない依頼の再試行と破棄は断る", async () => {
    const pending = Promise.withResolvers<IntakeDraftResult>()
    const { queue, latest } = start({ writeDraft: () => pending.promise })
    submit(queue, "甲")
    const id = checkedTaskIntakeRequestId("架空-1")
    const refused = { kind: "invalid", reason: "失敗した依頼でない" }

    expect(queue.retry(id)).toEqual(refused)
    expect(queue.discard(id)).toEqual(refused)

    pending.resolve({ kind: "failed", reason: "not-written" })
    await vi.waitFor(() => {
      expect(latest()).toMatchObject([{ progress: { kind: "failed" } }])
    })
    expect(queue.discard(id)).toEqual({ kind: "ok" })
    expect(latest()).toEqual([])
  })
})
