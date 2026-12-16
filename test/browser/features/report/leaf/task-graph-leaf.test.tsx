import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { TASK_GRAPH_METRICS } from "../../../../../src/browser/features/report/domain/task-graph-layout.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { useTaskBoardRequest } from "../../../../../src/browser/stores/task-board-request.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { TaskSummaryResult } from "../../../../../src/shared/repository/task-summary.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import { fakeTaskItem, knownTaskSummary } from "../../../../fixture/session-state.ts"
import { putSession, putState, stateWith } from "../../../session-store.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
  useTaskBoardRequest.setState(useTaskBoardRequest.getInitialState(), true)
})

type TaskGraphPart = Extract<A2uiReportComponent, { readonly component: "TaskGraph" }>

const NO_IMAGES = { kind: "none" } as const

const PART: TaskGraphPart = {
  id: "tg",
  component: "TaskGraph",
  title: "架空の登録の依存",
  tasks: ["A-1", "A-2", "A-3"],
  edges: [
    ["A-1", "A-3"],
    ["A-2", "A-3"],
  ],
  fold: "",
  aside: "",
}

/** 4 列で、A-2 → A-4 が列を越える。 */
const DEEP_PART: TaskGraphPart = {
  ...PART,
  tasks: ["A-1", "A-2", "A-3", "A-4"],
  edges: [
    ["A-1", "A-2"],
    ["A-2", "A-3"],
    ["A-2", "A-4"],
    ["A-3", "A-4"],
  ],
}

const LISTED = knownTaskSummary([
  fakeTaskItem("a-1", { summary: "架空の索引を作り直す", difficulty: "sonnet", loopable: "Y" }),
  fakeTaskItem("a-2", { summary: "架空の表記をそろえる", status: "done" }),
  fakeTaskItem("a-3", {
    summary: "架空の札を足す",
    waitingFor: ["a-1"],
    difficulty: "opus",
    loopable: "N",
  }),
])

function drawnWith(tasks: TaskSummaryResult, part: TaskGraphPart = PART) {
  putSession(stateWith({ tasks }))
  return renderDirectLeaf(part)
}

function cardTexts(): readonly string[] {
  return screen.getAllByRole("listitem").map((item) =>
    [...item.querySelectorAll("p, span")]
      .filter((element) => element.children.length === 0)
      .map((element) => element.textContent)
      .join("｜"),
  )
}

describe("TaskGraph の部品", () => {
  it("保存先が読めたら、カードごとに ID と印・題・属性の行・先に済ませる ID が読む順に出る", () => {
    drawnWith(LISTED)

    expect(cardTexts()).toEqual([
      "A-1｜● 着手可能｜架空の索引を作り直す｜難しさ sonnet・ループ可",
      "A-2｜✓ 完了｜架空の表記をそろえる",
      "A-3｜○ 依存の完了待ち｜架空の札を足す｜難しさ opus・手で進める｜先に済ませる: A-1・A-2",
    ])
  })

  it.each<readonly [string, TaskSummaryResult]>([
    ["読み込み中", { kind: "loading" }],
    ["読めない保存先", { kind: "unknown" }],
    ["保存先が無い", { kind: "no-beads" }],
    ["一覧に無い ID だけ", knownTaskSummary([fakeTaskItem("a-9")])],
  ])("%s のときは ID と依存の対だけが出て、押せない", (_, tasks) => {
    drawnWith(tasks)

    expect(cardTexts()).toEqual(["A-1", "A-2", "A-3｜先に済ませる: A-1・A-2"])
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("読み込み中に描いた図は、保存先が読めたあとに題と印を足す", () => {
    drawnWith({ kind: "loading" })
    act(() => {
      putState(stateWith({ tasks: LISTED }))
    })

    expect(cardTexts()[0]).toBe("A-1｜● 着手可能｜架空の索引を作り直す｜難しさ sonnet・ループ可")
  })

  it("一覧にあるカードを押すと、保存先の ID でタスクのモーダルを開く", () => {
    drawnWith(knownTaskSummary([fakeTaskItem("a-1", { summary: "架空の索引を作り直す" })]))

    const [first, second] = screen.getAllByRole("listitem")
    fireEvent.click(within(first ?? document.body).getByRole("button"))

    expect(useTaskBoardRequest.getState().request).toMatchObject({
      kind: "open",
      focus: { kind: "task", id: "a-1" },
      query: "",
    })
    expect(within(second ?? document.body).queryByRole("button")).toBeNull()
  })

  it("図の番号つきの題と、読み上げから外した矢印の SVG が出る", () => {
    putSession(stateWith({ tasks: LISTED }))
    const { container } = renderDirectLeaf(PART, NO_IMAGES, {
      ...PLAIN_LEAF_VALUE,
      captionNumber: { kind: "figure", ordinal: 1 },
    })

    expect(container.querySelector("[data-task-graph]")?.getAttribute("data-task-graph")).toBe(
      "columns",
    )
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true")
    expect(container.textContent).toContain("図1 架空の登録の依存")
  })

  it.each<readonly [string, string, TaskGraphPart]>([
    ["隣の列だけをつなぐ図", "columns", PART],
    ["4 列で列を越える対を持つ図", "tracks", DEEP_PART],
  ])("%s は %s の形で、対の数だけ矢印の線を引く", (_, kind, part) => {
    putSession(stateWith({ tasks: LISTED }))
    const { container } = renderDirectLeaf(part)

    expect(container.querySelector("[data-task-graph]")?.getAttribute("data-task-graph")).toBe(kind)
    expect(container.querySelectorAll("svg path")).toHaveLength(part.edges.length)
  })

  it("積む形で入ってくる対が 2 つ以上のカードだけ、先に済ませる行を画面に出す印を持つ", () => {
    putSession(stateWith({ tasks: LISTED }))
    const { container } = renderDirectLeaf(DEEP_PART)

    expect(
      [...container.querySelectorAll("[role=listitem]")].map((item) =>
        item.hasAttribute("data-task-graph-merge"),
      ),
    ).toEqual([false, false, false, true])
  })

  it("列の形では、入ってくる対が 2 つ以上のカードにも行を画面に出す印を付けない", () => {
    putSession(stateWith({ tasks: LISTED }))
    const { container } = renderDirectLeaf(PART)

    expect(container.querySelectorAll("[data-task-graph-merge]")).toHaveLength(0)
  })

  it("一覧に無い ID のカードは、配置が決めた縮んだ高さを受ける", () => {
    putSession(stateWith({ tasks: knownTaskSummary([fakeTaskItem("a-1")]) }))
    const { container } = renderDirectLeaf(PART)
    const heights = [...container.querySelectorAll<HTMLElement>("[role=listitem]")].map((item) =>
      item.style.getPropertyValue("--task-graph-slot-height"),
    )

    expect(heights).toEqual([
      `${String(TASK_GRAPH_METRICS.cardHeight)}rem`,
      `${String(TASK_GRAPH_METRICS.bareCardHeight)}rem`,
      `${String(TASK_GRAPH_METRICS.bareCardHeight)}rem`,
    ])
  })

  it("積む形でも、カードは読む順に並び、先に済ませる ID の行を持つ", () => {
    drawnWith(knownTaskSummary([]), DEEP_PART)

    expect(cardTexts()).toEqual([
      "A-1",
      "A-2｜先に済ませる: A-1",
      "A-3｜先に済ませる: A-2",
      "A-4｜先に済ませる: A-2・A-3",
    ])
  })
})
