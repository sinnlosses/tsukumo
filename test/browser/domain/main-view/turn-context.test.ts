import { describe, expect, it } from "vitest"

import {
  advanceTurnContext,
  EMPTY_TURN_CONTEXT,
  type TurnContext,
} from "../../../../src/browser/domain/main-view/turn-context.ts"
import type { SessionRecord } from "../../../../src/shared/session/session-record.ts"
import { requestRecord, toolRecord } from "../../../fixture/session-record.ts"

const fold = (records: readonly SessionRecord[]): TurnContext =>
  records.reduce<TurnContext>(
    (context, record) => advanceTurnContext(context, record),
    EMPTY_TURN_CONTEXT,
  )

const bash = (id: string, command: string): SessionRecord =>
  toolRecord({ toolUseId: id, input: { command } })

describe("bashTally", () => {
  it("同じやり取りで打った Bash の集計を持ち回し、新しい依頼で数え直す", () => {
    const before = fold([bash("a", "架空の検査"), bash("b", "架空の検査")])
    const after = fold([bash("a", "架空の検査"), requestRecord(), bash("b", "架空の検査")])

    expect(before.bashTally.get("架空の検査")?.runs).toBe(2)
    expect(after.bashTally.get("架空の検査")?.runs).toBe(1)
  })
})
