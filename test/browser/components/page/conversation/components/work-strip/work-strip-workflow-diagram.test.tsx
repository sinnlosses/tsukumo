import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import { useWorkStripSteps } from "../../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import type { BackgroundTask } from "../../../../../../../src/shared/session-driver/background-task.ts"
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

afterEach(() => {
  cleanup()
  useWorkStripSteps.setState(useWorkStripSteps.getInitialState(), true)
})

const PHASES = ["架空の計画", "架空の実装", "架空のレビュー", "架空の振り返り"]
const WORKFLOW = {
  taskId: checkedTaskId("wf-1"),
  kind: "workflow",
  description: "架空の流れ",
} satisfies BackgroundTask
const SHELL = {
  taskId: checkedTaskId("bash-1"),
  kind: "shell",
  description: "架空の待ち",
} satisfies BackgroundTask

const workPlan: SessionEvent = { ...plan(2, "", PHASES), phaseIds: PHASES }
const tasksChanged: SessionEvent = { kind: "background-tasks-changed", tasks: [WORKFLOW, SHELL] }
const IMPLEMENTER: WorkflowAgent = {
  index: 0,
  agentId: "agent-0",
  label: "架空の実装役",
  agentType: "fake:implementer",
  phaseTitle: "架空の実装",
  state: "done",
  queuedAt: 0,
  startedAt: 0,
  durationMs: 4000,
}
const reviewer = (index: number): WorkflowAgent => ({
  index,
  agentId: `agent-${String(index)}`,
  label: `架空のレビュー ${String(index)}`,
  phaseTitle: "架空のレビュー",
  state: "progress",
  queuedAt: 2,
  startedAt: 2,
})
const progressOf = (agents: readonly WorkflowAgent[]): SessionEvent => ({
  kind: "workflow-progress",
  progress: { taskId: WORKFLOW.taskId, phases: [], agents },
})

function openSteps(events: readonly SessionEvent[], first: SessionEvent = workPlan): HTMLElement {
  putSession(stateAfter([requestEvent(), first, ...events]))
  render(<WorkStrip stepsOpener="popover" />)
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: "手順" }))
  })
  return screen.getByRole("region", { name: "依頼の手順" })
}

describe("WorkStrip のワークフローの1段の図", () => {
  it("段はピルの区間と同じ数でワークプランの名前を持ち、帯は名札と末尾の語を読み上げる", () => {
    openSteps([tasksChanged, progressOf([IMPLEMENTER, reviewer(1)])])

    const diagram = screen.getByRole("region", { name: "架空の流れ の図" })
    const stages = [...diagram.querySelectorAll("[data-stage-key]")]
    expect(stages.map((stage) => stage.getAttribute("title")?.split(" · ")[0])).toEqual([
      "架空の計画",
      "架空の実装",
      "架空のレビュー",
      "架空の振り返り",
    ])
    expect(stages).toHaveLength(document.querySelectorAll("[data-segment-key]").length)
    expect(screen.getByRole("button", { name: "架空の実装役、4秒" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "架空のレビュー 1、作業中" })).toBeTruthy()
  })

  it("レーンの無い依頼の面の下端の行は「エージェント」「閉じる」を持ち、「開くレーン」を持たない", () => {
    const list = openSteps([tasksChanged, progressOf([IMPLEMENTER, reviewer(1)])])

    const keys = within(list).getByText(/閉じる/).parentElement
    expect(keys?.textContent).toContain("エージェント")
    expect(keys?.textContent).not.toContain("開くレーン")
  })

  it("矢印・始まりの点・目盛り・着手の箱・「これから」の箱・状態ごとの件数の札を持たない", () => {
    openSteps([tasksChanged, progressOf([IMPLEMENTER, reviewer(1)])])

    const diagram = screen.getByRole("region", { name: "架空の流れ の図" })
    expect(
      diagram.querySelectorAll(
        "[data-diagram-end], [data-arrow], [data-tick], [data-kind], marker",
      ),
    ).toHaveLength(0)
    expect(diagram.textContent).not.toContain("これから")
    expect(diagram.textContent).not.toContain("動いている 1")
  })

  it("フェーズの一覧の行を出さず、ワークフロースクリプトの行はバックグラウンドタスクの区画に無い", () => {
    const list = openSteps([tasksChanged, progressOf([IMPLEMENTER, reviewer(1)])])

    expect(list.querySelectorAll("[data-phase-indexes]")).toHaveLength(0)
    expect(list.textContent).toContain("バックグラウンドタスク（1 件）")
    expect(list.textContent).toContain("架空の待ち")
  })

  it("workflowRuns が空なら図を出さず、今の一覧のまま", () => {
    const list = openSteps([tasksChanged])

    expect(screen.queryByRole("region", { name: /の図$/ })).toBeNull()
    expect(list.querySelectorAll("[data-phase-indexes]")).toHaveLength(PHASES.length)
    expect(list.textContent).toContain("バックグラウンドタスク（2 件）")
  })

  it("帯が6本以上なら4本と「ほか n 件」にし、押すとその群の帯が全部出る", () => {
    const reviewers = [1, 2, 3, 4, 5, 6].map(reviewer)
    openSteps([tasksChanged, progressOf([IMPLEMENTER, ...reviewers])])
    const reviewerBands = (): number =>
      screen.queryAllByRole("button", { name: /^架空のレビュー \d、作業中$/ }).length

    const folded = reviewerBands()
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /^ほか 2 件/ }))
    })

    expect(folded).toBe(4)
    expect(reviewerBands()).toBe(6)
  })
})

describe("WorkStrip のワークフローの図の「メイン」", () => {
  const MAIN_PHASES = ["架空の着手", "架空の実装", "架空の送り出し"]
  const claimPlan: SessionEvent = { ...plan(0, "", MAIN_PHASES), phaseIds: MAIN_PHASES }
  const mainPlan = (current: number): SessionEvent => ({
    ...plan(current, "", MAIN_PHASES),
    phaseIds: MAIN_PHASES,
    delegatedRange: { kind: "range", first: 1, count: 1 },
  })
  const implementer: WorkflowAgent = { ...IMPLEMENTER, state: "progress", durationMs: undefined }
  const events = [
    bashStarted("claim-1"),
    bashFinished("claim-1"),
    mainPlan(1),
    tasksChanged,
    progressOf([implementer]),
  ]

  it("手順のある段の「メイン」を押すと、手元にその段のメインの手順が出る", () => {
    openSteps(events, claimPlan)

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "メインの手順 1 件" }))
    })

    const hand = screen.getByRole("region", { name: "架空の着手 の手元" })
    expect(hand.textContent).toContain("架空のコマンド claim-1")
    expect(
      screen.getByRole("button", { name: "メインの手順 1 件" }).getAttribute("aria-pressed"),
    ).toBe("true")
  })

  it("これからの段の「メイン」は押せない字で、押せる「メイン」は1つだけ", () => {
    openSteps(events, claimPlan)

    const diagram = screen.getByRole("region", { name: "架空の流れ の図" })
    const notes = [...diagram.querySelectorAll("[data-main]")]
    expect(notes.map((note) => note.querySelector("button") !== null)).toEqual([true, false])
    expect(notes[1]?.textContent).toBe("メイン")
  })
})

const stepStarted = (agentId: string, toolUseId: string, path: string): SessionEvent => ({
  kind: "workflow-step-started",
  agentId,
  toolUseId: checkedToolUseId(toolUseId),
  name: "Read",
  input: { file_path: path },
  cwd: "/架空/作業",
})

describe("WorkStrip のワークフローの図の手元", () => {
  const withModel = (agent: WorkflowAgent): WorkflowAgent => ({
    ...agent,
    agentType: "fake:implementer",
    model: "sonnet",
  })
  const modelTable: SessionEvent = {
    kind: "model-effort-support",
    models: [
      {
        model: "sonnet",
        resolvedModel: "claude-sonnet-5-5",
        displayName: "Sonnet 5.5",
        supportsEffort: true,
        effortLevels: [],
      },
    ],
  }

  it("走っているエージェントの手元が図の下に出て、帯と手元の頭にモデルの表示名が付く", () => {
    openSteps([
      modelTable,
      tasksChanged,
      progressOf([IMPLEMENTER, withModel(reviewer(1))]),
      stepStarted("agent-1", "tu-1", "/架空/a.ts"),
    ])

    const hand = screen.getByRole("region", { name: "架空のレビュー 1 の手元" })
    expect(hand.textContent).toContain("fake:implementer · Sonnet 5.5")
    expect(hand.textContent).toContain("/架空/a.ts")
    expect(
      screen
        .getByRole("button", { name: "架空のレビュー 1、Sonnet 5.5、作業中" })
        .getAttribute("aria-pressed"),
    ).toBe("false")
  })

  it("種類の無いエージェントの手元は「既定のエージェント」と言い、引き継ぎの行は出さない", () => {
    openSteps([tasksChanged, progressOf([reviewer(1)])])

    const hand = screen.getByRole("region", { name: "架空のレビュー 1 の手元" })
    expect(hand.textContent).toContain("既定のエージェント")
    expect(hand.textContent).not.toContain("引き継ぎ")
  })

  it("帯を押すと、そのエージェントの手元に替わる", () => {
    openSteps([tasksChanged, progressOf([IMPLEMENTER, reviewer(1)])])
    expect(screen.queryByRole("region", { name: "架空の実装役 の手元" })).toBeNull()

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "架空の実装役、4秒" }))
    })

    expect(screen.getByRole("region", { name: "架空の実装役 の手元" })).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "架空の実装役、4秒" }).getAttribute("aria-pressed"),
    ).toBe("true")
    expect(
      screen.getByRole("button", { name: "架空のレビュー 1、作業中" }).getAttribute("aria-pressed"),
    ).toBe("false")
  })

  it("手順が5件以上なら直近4件だけを出し、「すべて見る」で全部を同じ面に開く", () => {
    const steps = [1, 2, 3, 4, 5, 6].map((n) =>
      stepStarted("agent-1", `tu-${String(n)}`, `/架空/${String(n)}.ts`),
    )
    openSteps([tasksChanged, progressOf([IMPLEMENTER, reviewer(1)]), ...steps])
    const hand = screen.getByRole("region", { name: "架空のレビュー 1 の手元" })
    expect(hand.textContent).not.toContain("/架空/1.ts")
    expect(hand.textContent).toContain("/架空/6.ts")

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "手順 6件をすべて見る" }))
    })

    expect(hand.textContent).toContain("/架空/1.ts")
  })

  it("失敗したエージェントがいるときだけ、閉じた「手順」の口に赤い点が付く", () => {
    const failed: WorkflowAgent = { ...reviewer(1), state: "error", stopReason: "failed" }
    putSession(stateAfter([requestEvent(), workPlan, tasksChanged, progressOf([failed])]))
    render(<WorkStrip stepsOpener="popover" />)
    expect(screen.getByRole("button", { name: /失敗したエージェントがある/ })).toBeTruthy()
    cleanup()

    putSession(stateAfter([requestEvent(), workPlan, tasksChanged, progressOf([reviewer(1)])]))
    render(<WorkStrip stepsOpener="popover" />)
    expect(screen.queryByRole("button", { name: /失敗したエージェントがある/ })).toBeNull()
  })
})
