// report の草稿（書き始めから確定まで）が、導出（`mainViewTurnsOf`）でどう載り、どう外れるか。

import { describe, expect, it } from "vitest"

import { mainViewTurnsOf } from "../../../src/browser/stores/main-view-turn.ts"
import { createCallReview } from "../../../src/server/session-driver/core/call-review.ts"
import { reportEvents } from "../../../src/server/session-driver/core/message/sdk-report-message.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { reportDraftingOf } from "../../../src/shared/session/turn-progress.ts"
import { STAGED_PARTS } from "../../fixture/a2ui-component.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { checkedToolUseId } from "../../fixture/tool-use-id.ts"

// 部品の一覧の `report` は、書いている途中から草稿として描く。
// `report` は `tool-finished` まで預かられ、届いたあとも確定するまでステップに出ないので、そのあいだも草稿が残る。
describe("mainViewTurnsOf（report の草稿）", () => {
  const drafting = (toolUseId: string): SessionEvent => ({
    kind: "report-drafting",
    toolUseId: checkedToolUseId(toolUseId),
  })
  const part = (toolUseId: string, index: number): SessionEvent => {
    const component = STAGED_PARTS[index]
    if (component === undefined) {
      throw new Error(`架空の部品の ${String(index)} 番目が無い`)
    }
    return { kind: "report-draft-component", toolUseId, component }
  }
  const report = (toolUseId: string): readonly SessionEvent[] =>
    reportEvents(checkedToolUseId(toolUseId), { components: STAGED_PARTS }, [])
  const toolFinished = (toolUseId: string, isError: boolean): SessionEvent => ({
    kind: "tool-finished",
    toolUseId: checkedToolUseId(toolUseId),
    content: "",
    isError,
  })
  const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
  /** 駆動と同じく `CallReview` を通して畳み、1件ごとの姿を返す。 */
  const foldEach = (events: readonly SessionEvent[]): readonly SessionState[] => {
    const review = createCallReview()
    return events
      .flatMap((event) => review.pass(event))
      .reduce<readonly SessionState[]>(
        (states, event) => [
          ...states,
          applySessionEvent(states.at(-1) ?? INITIAL_SESSION_STATE, event, 0),
        ],
        [],
      )
  }
  const draftsOf = (state?: SessionState) =>
    state === undefined
      ? []
      : (mainViewTurnsOf(state)
          .at(-1)
          ?.drafts.map((draft) => [
            draft.toolUseId,
            draft.kind === "parts" ? draft.components.length : 0,
          ]) ?? [])
  const shownReportIds = (state?: SessionState) =>
    state === undefined
      ? []
      : (mainViewTurnsOf(state)
          .at(-1)
          ?.steps.flatMap((step) =>
            step.body.kind === "text" && step.origin.kind === "tool-report"
              ? [step.origin.toolUseId]
              : [],
          ) ?? [])

  it("書き始めてから根が届くまでは、白紙の草稿が載る", () => {
    const states = foldEach([requestEvent(), drafting("toolu_d1")])

    expect(draftsOf(states.at(-1))).toEqual([["toolu_d1", 0]])
  })

  it("部品が届くたびに、根から辿れる部品が草稿に載る", () => {
    const states = foldEach([requestEvent(), drafting("toolu_d1"), part("toolu_d1", 0)])
    const withLeaf = foldEach([
      requestEvent(),
      drafting("toolu_d1"),
      part("toolu_d1", 0),
      part("toolu_d1", 1),
      part("toolu_d1", 2),
    ])

    expect(draftsOf(states.at(-1))).toEqual([["toolu_d1", 1]])
    expect(draftsOf(withLeaf.at(-1))).toEqual([["toolu_d1", 3]])
  })

  it("届いた report が確定するまでは、記録の部品で同じ草稿を描き続け、確定してステップに出ると外れる", () => {
    const states = foldEach([
      requestEvent(),
      drafting("toolu_d1"),
      ...STAGED_PARTS.map((_, index) => part("toolu_d1", index)),
      ...report("toolu_d1"),
      toolFinished("toolu_d1", false),
    ])
    const held = states.at(-1)
    const settled = held === undefined ? undefined : applySessionEvent(held, finished, 0)

    expect(held !== undefined && reportDraftingOf(held.sdkTurn).kind).toBe("idle")
    expect(draftsOf(held)).toEqual([["toolu_d1", STAGED_PARTS.length]])
    expect(shownReportIds(held)).toEqual([])
    expect(draftsOf(settled)).toEqual([])
    expect(shownReportIds(settled)).toEqual(["toolu_d1"])
  })

  it("差し戻された report の草稿は保留として出続け、ステップには出ない", () => {
    const states = foldEach([
      requestEvent(),
      drafting("toolu_d1"),
      ...STAGED_PARTS.map((_, index) => part("toolu_d1", index)),
      ...report("toolu_d1"),
      toolFinished("toolu_d1", true),
    ])

    expect(draftsOf(states.at(-1))).toEqual([["toolu_d1", STAGED_PARTS.length]])
    expect(shownReportIds(states.at(-1))).toEqual([])
  })

  it("書き直しが始まっても草稿は一度も空にならず、部品が届くと同じ id が差し替わり、確定でステップに出る", () => {
    const states = foldEach([
      requestEvent(),
      drafting("toolu_d1"),
      ...STAGED_PARTS.map((_, index) => part("toolu_d1", index)),
      ...report("toolu_d1"),
      toolFinished("toolu_d1", true),
      drafting("toolu_d2"),
      part("toolu_d2", 0),
      ...report("toolu_d2"),
      toolFinished("toolu_d2", false),
    ])
    const fromRejection = states.slice(STAGED_PARTS.length)

    expect(fromRejection.every((state) => draftsOf(state).length > 0)).toBe(true)
    expect(draftsOf(states.at(-1))).toEqual([["toolu_d2", STAGED_PARTS.length]])
    expect(draftsOf(states.at(-3))).toEqual([["toolu_d2", STAGED_PARTS.length]])
  })

  it("次の report を書いているあいだは、伏せた前の report と次の草稿が並び、次が届くと前はステップに出る", () => {
    const first = [
      requestEvent(),
      drafting("toolu_d1"),
      ...STAGED_PARTS.map((_, index) => part("toolu_d1", index)),
      ...report("toolu_d1"),
      toolFinished("toolu_d1", false),
    ]
    const writingNext = foldEach([...first, drafting("toolu_d2"), part("toolu_d2", 0)]).at(-1)
    const nextArrived = foldEach([
      ...first,
      drafting("toolu_d2"),
      part("toolu_d2", 0),
      ...report("toolu_d2"),
      toolFinished("toolu_d2", false),
    ]).at(-1)

    expect(draftsOf(writingNext)).toEqual([
      ["toolu_d1", STAGED_PARTS.length],
      ["toolu_d2", 1],
    ])
    expect(draftsOf(nextArrived)).toEqual([["toolu_d2", STAGED_PARTS.length]])
    expect(shownReportIds(nextArrived)).toEqual(["toolu_d1"])
  })
})
