import { describe, expect, it } from "vitest"

import type {
  AgentBand,
  BandTail,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/band-group.ts"
import {
  bandTailWordOf,
  sheetBandLabelOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/workflow-diagram-view.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

const band = (overrides: Partial<AgentBand>): AgentBand => ({
  run: checkedTaskId("wf-1"),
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
    [{ kind: "running", elapsed: "2分10秒" }, "2分10秒"],
    [{ kind: "waiting" }, "待ち"],
    [{ kind: "done", elapsed: "4分" }, "4分"],
    [{ kind: "done", elapsed: "" }, "済み"],
    [{ kind: "sentBack" }, "差し戻し"],
    [{ kind: "stopped" }, "止まった"],
  ])("%o は「%s」", (tail, word) => {
    expect(bandTailWordOf(tail)).toBe(word)
  })
})

describe("sheetBandLabelOf", () => {
  it("名札・種類・モデル・やり直し・状態の語を読点で並べ、空の項は抜き、作業中は経過も言う", () => {
    expect(
      sheetBandLabelOf(
        band({
          agentType: "架空:implementer",
          redo: true,
          tail: { kind: "running", elapsed: "2分10秒" },
        }),
      ),
    ).toBe("架空の名札、架空:implementer、Sonnet 5.5、やり直し、作業中 2分10秒")
    expect(sheetBandLabelOf(band({ model: "", tail: { kind: "sentBack" } }))).toBe(
      "架空の名札、差し戻し",
    )
  })
})
