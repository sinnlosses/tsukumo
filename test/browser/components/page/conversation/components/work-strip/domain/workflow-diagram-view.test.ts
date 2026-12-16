import { describe, expect, it } from "vitest"

import type {
  AgentBand,
  BandTail,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/band-group.ts"
import {
  agentBandLabelOf,
  bandTailWordOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/workflow-diagram-view.ts"

const band = (overrides: Partial<AgentBand>): AgentBand => ({
  index: 0,
  state: "running",
  name: "架空の名札",
  model: "Sonnet 5.5",
  redo: false,
  tail: { kind: "running" },
  ...overrides,
})

describe("bandTailWordOf", () => {
  it.each<[BandTail, string]>([
    [{ kind: "running" }, "作業中"],
    [{ kind: "waiting" }, "待ち"],
    [{ kind: "done", elapsed: "4分" }, "4分"],
    [{ kind: "done", elapsed: "" }, "済み"],
    [{ kind: "sentBack" }, "差し戻し"],
    [{ kind: "stopped" }, "止まった"],
  ])("%o は「%s」", (tail, word) => {
    expect(bandTailWordOf(tail)).toBe(word)
  })
})

describe("agentBandLabelOf", () => {
  it("名札・モデル・末尾の語を読点で並べ、空のモデルは抜く", () => {
    expect(agentBandLabelOf(band({}))).toBe("架空の名札、Sonnet 5.5、作業中")
    expect(agentBandLabelOf(band({ model: "", tail: { kind: "sentBack" } }))).toBe(
      "架空の名札、差し戻し",
    )
  })
})
