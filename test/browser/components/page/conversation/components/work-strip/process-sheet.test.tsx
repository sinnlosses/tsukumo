import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import type { WorkflowAgent } from "../../../../../../../src/shared/session/workflow-step.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../fixture/tool-use-id.ts"
import {
  bashFinished,
  bashStarted,
  plan,
  stateAfter,
} from "../../../../../../fixture/work-strip-event.ts"
import { putSession } from "../../../../../session-store.ts"

const PHASES = ["計画", "調べ", "設計", "下書き", "実装", "受け入れ"].map((name) => `架空の${name}`)
const RUN = checkedTaskId("wf-1")

const planAt = (current: number): SessionEvent => ({
  ...plan(current, "", PHASES),
  phaseIds: PHASES,
})

/** 今の行（架空の実装）のエージェント。最後の1つだけが作業中。 */
const implementers = (count: number): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: RUN,
    phases: [],
    agents: Array.from({ length: count }, (_unused, index): WorkflowAgent => {
      const base = {
        index,
        agentId: `agent-${String(index)}`,
        label: `実装役${String(index)}`,
        phaseTitle: "架空の実装",
        queuedAt: index,
        startedAt: index,
      }
      return index === count - 1
        ? { ...base, state: "progress" }
        : { ...base, state: "done", durationMs: 4000 }
    }),
  },
})

const agentStep = (index: number, id: number): SessionEvent => ({
  kind: "workflow-step-started",
  agentId: `agent-${String(index)}`,
  toolUseId: checkedToolUseId(`agent-${String(index)}-${String(id)}`),
  name: "Read",
  input: { file_path: `/架空/役${String(index)}/${String(id)}.ts` },
  cwd: "/架空/作業",
})

const mainSteps = (prefix: string, count: number): readonly SessionEvent[] =>
  Array.from({ length: count }, (_unused, index) => `${prefix}-${String(index + 1)}`).flatMap(
    (id) => [bashStarted(id), bashFinished(id)],
  )

/** 済んだ4つの行がメインの手順を6件ずつ持ち、5つめの行でエージェントが動く依頼。 */
const events = (agentCount: number): readonly SessionEvent[] => [
  requestEvent(),
  ...[0, 1, 2, 3].flatMap((current) => [planAt(current), ...mainSteps(`p${String(current)}`, 6)]),
  planAt(4),
  {
    kind: "background-tasks-changed",
    tasks: [{ taskId: RUN, kind: "workflow", description: "架空の流れ" }],
  },
  implementers(agentCount),
  ...[1, 2, 3, 4, 5, 6].map((id) => agentStep(agentCount - 1, id)),
]

const click = (name: string | RegExp): void => {
  act(() => {
    fireEvent.click(screen.getByRole("button", { name }))
  })
}

function openSheet(agentCount: number): HTMLElement {
  putSession(stateAfter(events(agentCount)))
  render(<WorkStrip stepsOpener="popover" />)
  click("手順")
  return screen.getByRole("region", { name: "依頼の手順" })
}

const stageStatesOf = (list: HTMLElement): readonly (string | null)[] =>
  [...list.querySelectorAll("[data-stage-key]")].map((row) => row.getAttribute("data-stage-state"))

const expandedRowsOf = (list: HTMLElement): readonly (string | undefined)[] =>
  [...list.querySelectorAll("li[data-stage-key] > button[aria-expanded='true']")].map(
    (button) => button.closest("li")?.dataset["stageKey"],
  )

const handNamesOf = (list: HTMLElement): readonly (string | null)[] =>
  within(list)
    .getAllByRole("region", { name: /の手元$/ })
    .map((hand) => hand.getAttribute("aria-label"))

const press = (target: Element | null, key: string): void => {
  act(() => {
    fireEvent.keyDown(target ?? document.body, { key })
  })
}

const FOLD = /済んだ 4 フェーズ/

describe("「手順」の工程表", () => {
  it("開いた直後は済んだ4つを畳み、今の行だけが中身を持つ", () => {
    const list = openSheet(2)

    expect(within(list).getByRole("button", { name: FOLD })).toBeTruthy()
    expect(stageStatesOf(list)).toEqual(["current", "upcoming"])
    expect(handNamesOf(list)).toEqual(["実装役1 の手元"])
    expect(expandedRowsOf(list)).toEqual([])
  })

  it("「済んだ n フェーズ」を開いて中の行を押し、もう一度押して閉じても、畳み直さない", () => {
    const list = openSheet(2)

    click(FOLD)
    click(/^済み 架空の調べ/)

    expect(expandedRowsOf(list)).toEqual(["segment-1"])
    expect(stageStatesOf(list)).toHaveLength(6)

    click(/^済み 架空の調べ/)

    expect(expandedRowsOf(list)).toEqual([])
    expect(stageStatesOf(list)).toHaveLength(6)
  })

  it("「ほか n 件」を押すと、その行の担当が全部出る", () => {
    const list = openSheet(7)
    const badges = () => within(list).getAllByRole("button", { name: /^実装役\d、/ }).length

    expect(badges()).toBe(4)
    click(/^ほか 3 件/)

    expect(badges()).toBe(7)
    expect(document.activeElement).toBe(list)
  })

  it("担当のバッジを押すと、手元がそのエージェントに替わる", () => {
    const list = openSheet(2)

    click("実装役0、4秒")

    expect(handNamesOf(list)).toEqual(["実装役0 の手元"])
    expect(screen.getByRole("button", { name: "実装役0、4秒" }).getAttribute("aria-pressed")).toBe(
      "true",
    )
  })

  it("開いた行の「すべて見る」は、その行の手元だけを伸ばす", () => {
    const list = openSheet(2)
    click(FOLD)
    click(/^済み 架空の調べ/)
    const opened = within(list).getByRole("region", { name: "架空の調べ の手元" })
    const current = within(list).getByRole("region", { name: "実装役1 の手元" })

    act(() => {
      fireEvent.click(within(opened).getByRole("button", { name: "手順 6件をすべて見る" }))
    })

    expect(opened.textContent).toContain("架空のコマンド p1-1")
    expect(current.textContent).not.toContain("役1/1.ts")
    expect(within(current).getByRole("button", { name: "手順 6件をすべて見る" })).toBeTruthy()
  })

  it("↑↓ で開く行が移り、今の行へ戻ると今の行だけになる", () => {
    const list = openSheet(2)

    press(list, "ArrowUp")
    expect(expandedRowsOf(list)).toEqual(["segment-3"])
    expect(stageStatesOf(list)).toHaveLength(6)

    press(list, "ArrowUp")
    expect(expandedRowsOf(list)).toEqual(["segment-2"])

    press(list, "ArrowDown")
    press(list, "ArrowDown")
    expect(expandedRowsOf(list)).toEqual([])
    expect(handNamesOf(list)).toEqual(["実装役1 の手元"])
  })

  it("担当のバッジの並びの中の ←→ は手元を替え、行は動かさない。Tab で止まるのは並びに1つ", () => {
    const list = openSheet(3)
    const badges = within(within(list).getByRole("group", { name: "担当" })).getAllByRole("button")
    expect(badges.filter((badge) => badge.tabIndex === 0)).toHaveLength(1)

    act(() => {
      badges[2]?.focus()
    })
    press(document.activeElement, "ArrowLeft")

    expect(handNamesOf(list)).toEqual(["実装役1 の手元"])
    expect(document.activeElement).toBe(badges[1])
    expect(expandedRowsOf(list)).toEqual([])
  })

  it("閉じた行が消えてフォーカスの行き先が無くなったら、面の根へ移す", () => {
    const upTo = (current: number): readonly SessionEvent[] => [
      requestEvent(),
      ...Array.from({ length: current }, (_unused, index) => index).flatMap((index) => [
        planAt(index),
        ...mainSteps(`p${String(index)}`, 1),
      ]),
      planAt(current),
    ]
    putSession(stateAfter(upTo(3)))
    render(<WorkStrip stepsOpener="popover" />)
    click("手順")
    click(/^済み 架空の調べ/)
    act(() => {
      putSession(stateAfter(upTo(4)))
    })
    const row = screen.getByRole("button", { name: /^済み 架空の調べ/ })
    act(() => {
      row.focus()
    })

    click(/^済み 架空の調べ/)

    expect(screen.getByRole("button", { name: FOLD })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "依頼の手順" }))
  })

  it("面を閉じて開き直すと、開いた行も畳みも初めの姿に戻る", () => {
    openSheet(2)
    click(FOLD)
    click(/^済み 架空の調べ/)

    click("手順")
    click("手順")

    const list = screen.getByRole("region", { name: "依頼の手順" })
    expect(within(list).getByRole("button", { name: FOLD })).toBeTruthy()
    expect(stageStatesOf(list)).toEqual(["current", "upcoming"])
    expect(expandedRowsOf(list)).toEqual([])
  })
})
