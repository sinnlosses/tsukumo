import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type {
  MainViewStep,
  MainViewTurn,
} from "../../../../../../../src/shared/session/main-view-shape.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { queryClientWrapper } from "../../../../../query-client.tsx"
import { putSession } from "../../../../../session-store.ts"

// 本物の Markdown は遅延で読み込まれる重い部品なので、本文の字をそのまま出す代役に差し替える。
vi.mock("../../../../../../../src/browser/features/report/markdown.tsx", () => ({
  detailBlockClassName: "detail-block",
  textLeafClassNames: {},
  noteLeafClassNames: {},
  tableLeafClassNames: {},
  matrixLeafClassNames: {},
  compareLeafClassNames: {},
  statsLeafClassNames: {},
  checksClassName: () => undefined,
  Markdown: (props: { readonly text: string }) => <div>{props.text}</div>,
}))

const { PhaseList } =
  await import("../../../../../../../src/browser/components/page/conversation/components/main-view/phase-list.tsx")

afterEach(() => {
  cleanup()
})

function interim(id: number, title: string, seconds: number, skipped = false): MainViewStep {
  return {
    id,
    body: {
      kind: "text",
      report: { kind: "markdown", markdown: `${title}の本文` },
      firstLine: title,
      task: { kind: "none" },
      finishedPhase: {
        kind: "phase",
        label: title,
        duration: { kind: "known", milliseconds: seconds * 1000 },
        skipped,
      },
      changeSummary: { kind: "none" },
    },
    origin: { kind: "other" },
    mark: "interim-folded",
    actions: [],
    asides: [],
  }
}

const TURN: MainViewTurn = {
  id: 1,
  request: { text: "架空の依頼", images: [] },
  steps: [interim(0, "段A", 136), interim(1, "段B", 160), interim(2, "段C", 157)],
  hasInterimReport: true,
  droppedCount: 0,
  failure: { kind: "none" },
  drafts: [],
}

function renderList(turn: MainViewTurn = TURN, planCount = 5): void {
  putSession(INITIAL_SESSION_STATE)
  render(<PhaseList turn={turn} planCount={planCount} turnId={turn.id} />, {
    wrapper: queryClientWrapper(),
  })
}

function sheet(): HTMLElement {
  const dialog = document.querySelector("dialog")
  if (dialog === null) {
    throw new Error("板が無い")
  }
  return dialog
}

describe("PhaseList", () => {
  it("中間レポートを1行ずつ(✓・番号・題・所要)で並べる", () => {
    renderList()
    const rows = screen.getAllByRole("button", { name: /^✓|段/u })
    expect(rows).toHaveLength(3)
    expect(rows[0]?.textContent).toContain("段A")
    expect(rows[0]?.textContent).toContain("2:16")
    expect(rows[1]?.textContent).toContain("2:40")
  })

  it("飛ばした段の行と板の頭は「/」と is-skipped、済んだ段は ✓ のまま", () => {
    const skippedTurn = {
      ...TURN,
      steps: [interim(0, "段A", 1), interim(1, "段B", 0, true)],
    }
    renderList(skippedTurn)
    const marks = (root: ParentNode) =>
      [...root.querySelectorAll("span[aria-hidden]")]
        .filter((node) => node.textContent === "✓" || node.textContent === "/")
        .map((node) => [node.textContent, node.className.includes("is-skipped")])

    expect(marks(screen.getByRole("button", { name: /段A/u }))).toEqual([["✓", false]])
    expect(marks(screen.getByRole("button", { name: /段B/u }))).toEqual([["/", true]])

    fireEvent.click(screen.getByRole("button", { name: /段B/u }))
    expect(marks(sheet())).toEqual([["/", true]])

    fireEvent.click(within(sheet()).getByRole("button", { name: /^前のフェーズ/u }))
    expect(marks(sheet())).toEqual([["✓", false]])
  })

  it("中間レポートもワークプランも無いときは何も描かない", () => {
    renderList({ ...TURN, steps: [] }, 0)
    expect(document.body.textContent).toBe("")
  })

  it("ワークプランがあって中間レポートがまだ無いときは、読み上げに出ない1行ぶんの場所だけ置く", () => {
    renderList({ ...TURN, steps: [] })
    expect(screen.queryByRole("button")).toBeNull()
    expect(document.querySelector("section[aria-hidden='true']")).not.toBeNull()
  })

  it("最終レポートのあるやり取りでは、中間レポートがあっても何も描かない（経過の畳みで読む）", () => {
    const finalStep: MainViewStep = { ...interim(2, "最終", 1), mark: "final" }
    renderList({ ...TURN, steps: [interim(0, "段A", 1), interim(1, "段B", 1), finalStep] })
    expect(document.body.textContent).toBe("")
  })

  it("行を押すと板が開き、頭に n/N · 所要・題、中に本文が出る", () => {
    renderList()
    fireEvent.click(screen.getByRole("button", { name: /段B/u }))

    expect(sheet().hasAttribute("open")).toBe(true)
    expect(within(sheet()).getByText("2/5 · 2:40")).toBeTruthy()
    expect(within(sheet()).getByText("段Bの本文")).toBeTruthy()
  })

  it("‹ › で前後の段の本文に替わり、端では押せない側が aria-disabled になる", () => {
    renderList()
    fireEvent.click(screen.getByRole("button", { name: /段A/u }))

    const previous = within(sheet()).getByRole("button", { name: /^前のフェーズ/u })
    expect(previous.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(previous)
    expect(within(sheet()).getByText("段Aの本文")).toBeTruthy()

    fireEvent.click(within(sheet()).getByRole("button", { name: "次のフェーズ 2/5" }))
    expect(within(sheet()).getByText("段Bの本文")).toBeTruthy()

    fireEvent.click(within(sheet()).getByRole("button", { name: "次のフェーズ 3/5" }))
    const next = within(sheet()).getByRole("button", { name: /^次のフェーズ/u })
    expect(next.getAttribute("aria-disabled")).toBe("true")
  })

  it("Esc で板が閉じる", () => {
    renderList()
    fireEvent.click(screen.getByRole("button", { name: /段A/u }))
    fireEvent.keyDown(document, { key: "Escape" })

    expect(sheet().hasAttribute("open")).toBe(false)
  })
})
