import { afterEach, describe, expect, it } from "vitest"

import {
  MAIN_SHEET,
  type SheetOwner,
  type SheetTouch,
  sheetTouchOf,
  useWorkStripSteps,
} from "../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import { checkedTaskId } from "../../../../../fixture/task-id.ts"

const UNTOUCHED_MAIN: SheetTouch = {
  owner: MAIN_SHEET,
  doneExpanded: false,
  stage: { kind: "untouched" },
  unfoldedStages: [],
}

/** 開いている一覧で、`owner` の工程表に効く開閉。一覧が開いていなければ無い。 */
function touchFor(owner: SheetOwner): SheetTouch | undefined {
  const { opened } = useWorkStripSteps.getState()
  return opened.kind === "steps" ? sheetTouchOf(opened.touch, owner) : undefined
}

afterEach(() => {
  useWorkStripSteps.setState(useWorkStripSteps.getInitialState(), true)
})

describe("useWorkStripSteps のフェーズの詳細", () => {
  it("togglePhase で開き、同じ区間をもう一度押すと閉じ、別の区間なら入れ替わる", () => {
    const { togglePhase } = useWorkStripSteps.getState()

    togglePhase(2, "segment-0")
    const opened = useWorkStripSteps.getState().opened
    togglePhase(2, "segment-1")
    const swapped = useWorkStripSteps.getState().opened
    togglePhase(2, "segment-1")
    const closed = useWorkStripSteps.getState().opened

    expect(opened).toEqual({ kind: "phase", exchange: 2, segmentKey: "segment-0" })
    expect(swapped).toEqual({ kind: "phase", exchange: 2, segmentKey: "segment-1" })
    expect(closed).toEqual({ kind: "closed" })
  })

  it("手順の一覧を開く操作（toggle・openAtTop・openAtFailure）でフェーズの詳細は閉じる", () => {
    const state = useWorkStripSteps.getState()

    state.togglePhase(2, "segment-0")
    state.toggle(2)
    const afterToggle = useWorkStripSteps.getState().opened
    state.togglePhase(2, "segment-0")
    state.openAtTop(2)
    const afterTop = useWorkStripSteps.getState().opened
    state.togglePhase(2, "segment-0")
    state.openAtFailure(2)
    const afterFailure = useWorkStripSteps.getState().opened

    expect(afterToggle.kind).toBe("steps")
    expect(afterTop.kind).toBe("steps")
    expect(afterFailure.kind).toBe("steps")
  })

  it("面の中で開いたものは、閉じて開き直すと初めの姿に戻り、別のやり取りには書かない", () => {
    const state = useWorkStripSteps.getState()
    const run = checkedTaskId("wf-1")

    state.toggle(2)
    state.expandDone(2, MAIN_SHEET)
    state.unfoldStage(2, MAIN_SHEET, "segment-0")
    state.selectAgent(2, MAIN_SHEET, run, 3)
    state.unfoldStage(5, MAIN_SHEET, "segment-1")
    const touched = touchFor(MAIN_SHEET)
    state.closeSteps()
    state.toggle(2)
    const reopened = touchFor(MAIN_SHEET)
    state.expandDone(2, MAIN_SHEET)
    state.openAtFailure(2)

    expect(touched).toMatchObject({
      doneExpanded: true,
      unfoldedStages: ["segment-0"],
      agent: { run, index: 3 },
    })
    expect(reopened).toEqual(UNTOUCHED_MAIN)
    expect(touchFor(MAIN_SHEET)).toEqual(UNTOUCHED_MAIN)
  })

  it("行の開閉とエージェントの選択で、全部出した手元は畳まれ、済んだフェーズの畳みは変わらない", () => {
    const state = useWorkStripSteps.getState()
    const changes = [
      () => {
        state.openStage(2, MAIN_SHEET, { sheet: "open", key: "segment-1" })
      },
      () => {
        state.closeStage(2, MAIN_SHEET)
      },
      () => {
        state.selectAgent(2, MAIN_SHEET, checkedTaskId("wf-1"), 3)
      },
    ]

    state.toggle(2)
    state.expandDone(2, MAIN_SHEET)
    for (const change of changes) {
      state.expandHand(2, MAIN_SHEET, "main-segment-4")
      expect(touchFor(MAIN_SHEET)).toMatchObject({ expandedHand: "main-segment-4" })
      change()
      expect(touchFor(MAIN_SHEET)).not.toHaveProperty("expandedHand")
      expect(touchFor(MAIN_SHEET)).toMatchObject({ doneExpanded: true })
    }
    expect(touchFor(MAIN_SHEET)).toMatchObject({ stage: { kind: "none" } })
  })

  it("開いたものは触った工程表にだけ効き、別の工程表を触ると前の工程表の開きは残らない", () => {
    const state = useWorkStripSteps.getState()
    const laneA = { kind: "lane", run: checkedTaskId("wf-a") } as const
    const laneB = { kind: "lane", run: checkedTaskId("wf-b") } as const

    state.toggle(2)
    state.unfoldStage(2, laneB, "segment-1")
    expect([laneA, laneB, MAIN_SHEET].map((owner) => touchFor(owner)?.unfoldedStages)).toEqual([
      [],
      ["segment-1"],
      [],
    ])

    state.expandDone(2, laneA)
    expect(touchFor(laneA)).toMatchObject({ doneExpanded: true, unfoldedStages: [] })
    expect(touchFor(laneB)?.unfoldedStages).toEqual([])
  })

  it("resetTouch は開いたものだけを戻し、openSheet は開く工程表を1つに替えて着地の先にする", () => {
    const state = useWorkStripSteps.getState()
    const laneA = { kind: "lane", run: checkedTaskId("wf-a") } as const

    state.toggle(2)
    state.expandDone(2, laneA)
    state.resetTouch(2)
    expect(touchFor(laneA)?.doneExpanded).toBe(false)

    state.expandDone(2, laneA)
    state.openSheet(2, MAIN_SHEET)
    expect(useWorkStripSteps.getState().opened).toMatchObject({
      openedOwner: MAIN_SHEET,
      landing: { kind: "lane" },
    })
    state.openSheet(2, laneA)
    expect(useWorkStripSteps.getState().opened).toMatchObject({ openedOwner: laneA })
    expect(touchFor(laneA)?.doneExpanded).toBe(false)
  })

  it("landOnLane は着地の先を開いたレーンにし、同じレーンを続けて選んでも合図を替え、開いたものは残す", () => {
    const state = useWorkStripSteps.getState()

    state.toggle(2)
    state.expandDone(2, MAIN_SHEET)
    state.landOnLane(2)
    const first = useWorkStripSteps.getState().opened
    state.landOnLane(2)
    const second = useWorkStripSteps.getState().opened

    expect(first).toMatchObject({ landing: { kind: "lane" }, touch: { doneExpanded: true } })
    expect(second).toMatchObject({ landing: { kind: "lane" }, touch: { doneExpanded: true } })
    expect(first).not.toEqual(second)
  })

  it("landOnLane は手順の一覧が開いていないやり取りには書かない", () => {
    const state = useWorkStripSteps.getState()

    state.landOnLane(2)
    const closed = useWorkStripSteps.getState().opened
    state.toggle(3)
    state.landOnLane(2)

    expect(closed).toEqual({ kind: "closed" })
    expect(useWorkStripSteps.getState().opened).toMatchObject({ landing: { kind: "top" } })
  })

  it("closeSteps は全体の詳細だけを閉じ、フェーズの詳細は触らない", () => {
    const state = useWorkStripSteps.getState()

    state.togglePhase(2, "segment-0")
    state.closeSteps()
    const phaseKept = useWorkStripSteps.getState().opened.kind
    state.toggle(2)
    state.closeSteps()
    const closed = useWorkStripSteps.getState().opened

    expect(phaseKept).toBe("phase")
    expect(closed).toEqual({ kind: "closed" })
  })

  it("togglePhase で手順の一覧は閉じ、closePhase は一覧を触らない", () => {
    const state = useWorkStripSteps.getState()

    state.toggle(2)
    state.togglePhase(2, "segment-0")
    const phase = useWorkStripSteps.getState().opened
    state.closePhase()
    const closed = useWorkStripSteps.getState().opened
    state.toggle(2)
    state.closePhase()
    const stepsKept = useWorkStripSteps.getState().opened.kind

    expect(phase.kind).toBe("phase")
    expect(closed).toEqual({ kind: "closed" })
    expect(stepsKept).toBe("steps")
  })
})
