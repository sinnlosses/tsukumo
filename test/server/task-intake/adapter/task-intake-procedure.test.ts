import { createRouterClient, ORPCError } from "@orpc/server"
import { describe, expect, it } from "vitest"

import { taskIntakeProcedure } from "../../../../src/server/task-intake/adapter/task-intake-procedure.ts"
import { createTaskIntakeQueue } from "../../../../src/server/task-intake/core/task-intake-queue.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { checkedTaskIntakeRequestId } from "../../../fixture/task-intake.ts"

const SLOT = checkedSessionSlot(1)
const HOME = "/架空の本体"

function start() {
  const queue = createTaskIntakeQueue({
    now: () => 0,
    newId: () => checkedTaskIntakeRequestId("架空"),
    writeDraft: () => new Promise(() => {}),
    register: () => Promise.resolve({ kind: "registered" }),
    findRegistered: () => Promise.resolve(false),
    prepareReaction: () => () => {},
  })
  queue.setWorkplaces([{ home: HOME, homeName: "架空", slots: [], publishesToIssue: false }])
  return createRouterClient(taskIntakeProcedure({ taskIntake: queue }))
}

function codeAndData(error: unknown) {
  if (!(error instanceof ORPCError)) {
    throw error
  }
  return { code: String(error.code), data: error.data }
}

describe("受付の手続き", () => {
  it("作業先の候補に無い送信と、失敗していない依頼の再試行・破棄を断る", async () => {
    const client = start()
    const unlisted = client.submit({
      text: "架空の依頼",
      workplace: { home: HOME, workRepo: "架空の別リポジトリ" },
      voiceSlot: SLOT,
    })

    await expect(unlisted.catch(codeAndData)).resolves.toEqual({
      code: "REFUSED",
      data: { reason: "受付の作業先の候補に無い" },
    })
    for (const refused of [
      client.retry({ id: checkedTaskIntakeRequestId("架空") }),
      client.discard({ id: checkedTaskIntakeRequestId("架空") }),
    ]) {
      await expect(refused.catch(codeAndData)).resolves.toEqual({
        code: "REFUSED",
        data: { reason: "失敗した依頼でない" },
      })
    }
  })

  it.each([
    { length: 0, accepted: false },
    { length: 1, accepted: true },
    { length: 4000, accepted: true },
    { length: 4001, accepted: false },
  ])("依頼の文が $length 字なら受理は $accepted", async ({ length, accepted }) => {
    const sent = start().submit({
      text: "あ".repeat(length),
      workplace: { home: HOME },
      voiceSlot: SLOT,
    })

    await expect(
      sent.then(
        () => true,
        () => false,
      ),
    ).resolves.toBe(accepted)
  })
})
