import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DiaryBook } from "../../../../../../../src/browser/components/page/achievement/components/diary-book/diary-book.tsx"
import type {
  DiaryBookModel,
  DiaryBookPage,
} from "../../../../../../../src/browser/components/page/achievement/hooks/use-diary-book.ts"
import { dateKey } from "../../../../../../fixture/date-key.ts"

/** 見開きの左ページの欄（名前の題・できるようになったこと・ほかに終えたこと・リボン）と、右ページの段落の時刻だけを測る。日記は架空。 */

afterEach(() => {
  cleanup()
})

const NOOP = (): void => {}
const NOOP_DATE = (_date: string): void => {}

type ReadyPage = Extract<DiaryBookPage, { readonly kind: "ready" }>

const FIELD_PAGE: ReadyPage = {
  kind: "ready",
  date: dateKey("2026-09-16"),
  kanjiDate: "九月十六日",
  weekday: "水曜日",
  lampLevel: "bright",
  lampLabel: "灯り　明るい",
  bookmark: { kind: "none" },
  dayField: {
    kind: "fields",
    name: "架空の日",
    abilities: [
      {
        taskId: "架空-1",
        text: "架空のできること1",
        summary: "架空の題1",
        bookmark: { kind: "placed", reason: "架空の理由" },
      },
      {
        taskId: "架空-2",
        text: "架空のできること2",
        summary: "架空の題2",
        bookmark: { kind: "none" },
      },
    ],
    bookmarkMelted: true,
  },
  tasks: {
    items: [
      { id: "架空-3", summary: "架空の題3" },
      { id: "架空-4", summary: "架空の題4" },
      { id: "架空-5", summary: "架空の題5" },
      { id: "架空-6", summary: "架空の題6" },
    ],
    moreCount: 1,
  },
  badges: [{ kind: "graduation", key: "graduation-架空-3", taskId: "架空-3" }],
  right: {
    kind: "written",
    paragraphs: [
      { key: "p0", body: "架空の段落1。" },
      { key: "p0-1", body: "架空の段落2。" },
      { key: "p1", body: "架空の書き足し。", timeLabel: "〔22:10〕" },
    ],
  },
  portraitName: "架空の名前",
  portrait: { portraitUrl: undefined, altText: "架空の名前" },
  focusedTaskId: "架空-2",
}

const PLAIN_PAGE: ReadyPage = {
  ...FIELD_PAGE,
  bookmark: { kind: "placed", taskId: "架空-1", summary: "架空の題1", reason: "架空の理由" },
  dayField: { kind: "none" },
  focusedTaskId: undefined,
}

function renderBook(page: DiaryBookPage): void {
  const model: DiaryBookModel = {
    open: true,
    openNote: "この日の日記から開きました",
    dialogLabel: "九月十六日の日記",
    page,
    previous: undefined,
    next: undefined,
    toc: { open: false, months: [] },
    onOpenFromDiarySection: NOOP,
    onPrevious: NOOP,
    onNext: NOOP,
    onToggleToc: NOOP,
    onSelectTocDate: NOOP_DATE,
    onClose: NOOP,
  }
  render(<DiaryBook {...model} />)
}

function follows(before: Node, after: Node): boolean {
  return (before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

describe("DiaryBook（この日の名前とできるようになったこと）", () => {
  it("左ページは名前の題 → できるようになったこと → ほかに終えたこと（残り全件の数）の順", () => {
    renderBook(FIELD_PAGE)

    const title = screen.getByRole("heading", { name: "架空の日" })
    const abilities = screen.getByRole("region", { name: "できるようになったこと" })
    const others = screen.getByText("ほかに終えたこと（5 件）")
    expect(follows(title, abilities)).toBe(true)
    expect(follows(abilities, others)).toBe(true)
    expect(screen.getByText("ほか 1 件")).toBeDefined()
    expect(screen.queryByText("この日に終えたこと")).toBeNull()
  })

  it("行は文・ID・写した題を読むだけで、押せる要素にしない。しおりの行に印と理由、押して開いた行に data-focused", () => {
    renderBook(FIELD_PAGE)

    const region = screen.getByRole("region", { name: "できるようになったこと" })
    expect(within(region).queryAllByRole("button")).toEqual([])
    const rows = within(region).getAllByRole("listitem")
    expect(rows.map((row) => row.dataset["focused"])).toEqual(["false", "true"])
    expect(rows.map((row) => row.dataset["bookmark"])).toEqual(["true", "false"])
    expect(rows[0]?.textContent).toContain("架空の題1")
    expect(rows[0]?.querySelector("q")?.textContent).toBe("架空の理由")
    expect(rows[1]?.textContent).toContain("架空-2")
  })

  it("しおりを溶かした日は、しおりのリボンの区画を出さない", () => {
    renderBook(FIELD_PAGE)
    expect(screen.queryByText("しおり ── この日のいちばん")).toBeNull()
  })

  it("ほかに終えたことが0件の日は、節ごと出さない", () => {
    renderBook({ ...FIELD_PAGE, tasks: { items: [], moreCount: 0 } })
    expect(screen.queryByText(/ほかに終えたこと/)).toBeNull()
  })

  it("欄の無い日は、今の形（リボン・「この日に終えたこと」）のまま", () => {
    renderBook(PLAIN_PAGE)

    expect(screen.getByText("しおり ── この日のいちばん")).toBeDefined()
    expect(screen.getByText("この日に終えたこと")).toBeDefined()
    expect(screen.queryByRole("heading", { name: "架空の日" })).toBeNull()
    expect(screen.queryByRole("region", { name: "できるようになったこと" })).toBeNull()
  })

  it("右ページは空行で分けた段落を別の <p> にし、時刻は書き足しの段落の頭にだけ出る", () => {
    renderBook(FIELD_PAGE)

    const first = screen.getByText("架空の段落1。")
    const second = screen.getByText("架空の段落2。")
    expect([first.tagName, second.tagName]).toEqual(["P", "P"])
    expect(first).not.toBe(second)
    expect(screen.getAllByText(/〔\d\d:\d\d〕/).map((node) => node.textContent)).toEqual([
      "〔22:10〕",
    ])
    expect(screen.getByText("架空の書き足し。", { exact: false }).textContent).toContain(
      "〔22:10〕",
    )
  })
})
