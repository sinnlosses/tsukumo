import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RequestBlock } from "../../../../../../../src/browser/components/page/conversation/components/main-view/request-block.tsx"
import type { MainViewRequest } from "../../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { useTaskBoardRequest } from "../../../../../../../src/browser/stores/task-board-request.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../../../src/shared/repository/task-summary.ts"

// 依頼とタスクはすべて手で書いた架空のもの（実物の会話は使わない）。

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const TASK: TaskSummaryItem = {
  id: "TK-2100",
  summary: "架空のタスクの題",
  status: { kind: "known", status: "todo" },
  dependencies: [],
  waitingFor: [],
  labels: [],
  difficulty: undefined,
  loopable: undefined,
  importance: "normal",
  urgency: "normal",
  body: "",
  location: { kind: "none" },
  createdAtEpochMilliseconds: 0,
}

const KNOWN: TaskSummaryResult = { kind: "known", items: [TASK], omittedClosedCount: 0 }
const LOADING: TaskSummaryResult = { kind: "loading" }

function image(id: string): MainViewRequest["images"][number] {
  return { kind: "sent", id, thumbnail: "data:image/png;base64,AAAA" }
}

function renderBlock(
  text: string,
  options: {
    tasks?: TaskSummaryResult
    images?: MainViewRequest["images"]
    documents?: MainViewRequest["documents"]
    at?: number
    withTime?: boolean
  } = {},
): void {
  render(
    <RequestBlock
      request={{
        text,
        images: options.images ?? [],
        documents: options.documents ?? [],
        ...(options.at === undefined ? {} : { at: options.at }),
      }}
      tasks={options.tasks ?? LOADING}
      withTime={options.withTime ?? false}
    />,
  )
}

/** 地の文が10行に収まらず切れていることにする。 */
function pretendClamped(): void {
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(100)
}

describe("RequestBlock", () => {
  it("withTime のときだけ、送った時刻を time 要素で出す", () => {
    renderBlock("架空の依頼", { at: 1_767_236_640_000, withTime: true })
    expect(document.querySelector("time")).not.toBeNull()
    cleanup()
    renderBlock("架空の依頼", { at: 1_767_236_640_000 })
    expect(document.querySelector("time")).toBeNull()
  })

  it("コマンドとタスクIDだけの依頼は、3つの札だけを出し、地の文と「全文」は出さない", () => {
    pretendClamped()
    renderBlock("/demo-plugin:next-task tk-2100", { tasks: KNOWN })

    expect(screen.getByText("/next-task")).toBeDefined()
    expect(screen.getByText("TK-2100")).toBeDefined()
    expect(screen.getByText("架空のタスクの題")).toBeDefined()
    expect(document.querySelector("section > div + div")).toBeNull()
    expect(screen.queryByRole("button", { name: "全文" })).toBeNull()
  })

  it("文の途中のIDは地の文に字が残り、札の列には出ない", () => {
    renderBlock("逆に tk-2100 とかぶるかもしれないけど", { tasks: KNOWN })

    const chip = screen.getByRole("button", { name: "tk-2100" })
    const text = chip.closest("section")?.textContent ?? ""
    expect(text).toContain("逆に tk-2100")
    expect(text).toContain(" とかぶるかもしれないけど")
    expect(screen.queryByText("架空のタスクの題")).toBeNull()
  })

  it("切り詰めの外に隠れた地の文の札は Tab で止まらず、見えている札は止まる", () => {
    pretendClamped()
    const rectTop = new Map<string, number>([
      ["TK-2100", 10],
      ["TK-2101", 90],
    ])
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = rectTop.get(this.textContent ?? "") ?? 0
      const isLines = this.className.includes("request-lines")
      const bottom = isLines ? 40 : top + 20
      return new DOMRect(0, top, 0, bottom - top)
    })
    const second: TaskSummaryItem = { ...TASK, id: "TK-2101" }
    renderBlock("TK-2100 と\n\n\n\n\nTK-2101 を見て", {
      tasks: { kind: "known", items: [TASK, second], omittedClosedCount: 0 },
    })

    expect(screen.getByRole("button", { name: "TK-2100" }).getAttribute("tabindex")).toBe("0")
    expect(screen.getByRole("button", { name: "TK-2101" }).getAttribute("tabindex")).toBe("-1")
  })

  describe.each([
    ["地の文の中の札", "逆に TK-2100 とかぶる", "TK-2100"],
    ["札の列のIDの札", "/next-task TK-2100", "TK-2100"],
  ])("%s", (_name, text, label) => {
    const OPENED_TASK = { kind: "open", focus: { kind: "task", id: "TK-2100" } }

    afterEach(() => {
      useTaskBoardRequest.getState().close()
    })

    it("クリックでそのタスクを選んで開く頼みになる", () => {
      renderBlock(text, { tasks: KNOWN })
      fireEvent.click(screen.getByRole("button", { name: label }))
      expect(useTaskBoardRequest.getState().request).toMatchObject(OPENED_TASK)
    })

    it("Enter で開く頼みになる", () => {
      renderBlock(text, { tasks: KNOWN })
      fireEvent.keyDown(screen.getByRole("button", { name: label }), { key: "Enter" })
      expect(useTaskBoardRequest.getState().request).toMatchObject(OPENED_TASK)
    })

    it("Space で開く頼みになり、既定の動作は止める", () => {
      renderBlock(text, { tasks: KNOWN })
      const notPrevented = fireEvent.keyDown(screen.getByRole("button", { name: label }), {
        key: " ",
      })
      expect(notPrevented).toBe(false)
      expect(useTaskBoardRequest.getState().request).toMatchObject(OPENED_TASK)
    })
  })

  it("一覧に無いIDと、一覧が届いていないときは、タスクの札を出さない", () => {
    renderBlock("TK-999 を見て", { tasks: KNOWN })
    expect(screen.queryByText("架空のタスクの題")).toBeNull()
    expect(screen.getByText("TK-999 を見て")).toBeDefined()
    cleanup()

    renderBlock("TK-2100 を見て", { tasks: LOADING })
    expect(screen.queryByText("架空のタスクの題")).toBeNull()
    expect(screen.getByText("TK-2100 を見て")).toBeDefined()
  })

  it("10行に収まる依頼は「全文」を出さない", () => {
    renderBlock("架空の短い依頼")

    expect(screen.getByText("架空の短い依頼")).toBeDefined()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("11行以上で切れている依頼は、「全文」で元の文面を開き、「畳む」で戻る", () => {
    pretendClamped()
    renderBlock("/demo:cmd 架空の1行目\n架空の2行目\n架空の3行目")

    fireEvent.click(screen.getByRole("button", { name: "全文" }))
    expect(screen.getByRole("button", { name: "畳む" }).previousElementSibling?.textContent).toBe(
      "/demo:cmd 架空の1行目\n架空の2行目\n架空の3行目",
    )
    fireEvent.click(screen.getByRole("button", { name: "畳む" }))
    expect(screen.getByRole("button", { name: "全文" })).toBeDefined()
  })

  it("添えた文書は札として並び、押せる要素を持たない", () => {
    renderBlock("架空の依頼", {
      documents: [{ format: "text", name: "架空のメモ.md", bytes: 3072 }],
    })

    expect(screen.getByText("架空のメモ.md")).toBeDefined()
    expect(screen.getByText("テキスト・3 KB")).toBeDefined()
    expect(screen.queryByRole("button", { name: "全文" })).toBeNull()
  })

  it("画像は畳んだままでコピーが見え、「全文」の理由にならない", () => {
    renderBlock("架空の依頼", { images: [image("a")] })

    expect(document.querySelectorAll("img")).toHaveLength(1)
    expect(screen.queryByRole("button", { name: "全文" })).toBeNull()
  })

  it("「全文」で開いても、添えた画像は1枚ずつのまま", () => {
    pretendClamped()
    renderBlock("1行目\n2行目\n3行目", { images: [image("a"), image("b")] })

    expect(document.querySelectorAll("img")).toHaveLength(2)
    fireEvent.click(screen.getByRole("button", { name: "全文" }))
    expect(document.querySelectorAll("img")).toHaveLength(2)
  })

  it("頭の1行が指す箱はバッジで出し、1行の字は地の文に出さない（slash コマンドつきも）", () => {
    const line = "{{map: 架空の箱}} 架空の表示名（中の箱）: 架空の役割"
    renderBlock(`/x 架空の依頼\n${line}`)

    const badge = screen.getByTestId("map-box-badge")
    expect(badge.textContent).toBe("架空の表示名中")
    expect(screen.getByText("/x")).toBeTruthy()
    expect(screen.queryByText(/\{\{map:/)).toBeNull()
    expect(screen.getByText("架空の依頼")).toBeTruthy()
  })

  it("ページの h2 はこの塊の1つ", () => {
    renderBlock("/x 架空の依頼", { tasks: KNOWN })

    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1)
  })

  it("狭い画面専用の板を持たない", () => {
    renderBlock("架空の1行目\n架空の2行目")

    expect(document.querySelector("dialog")).toBeNull()
  })
})
