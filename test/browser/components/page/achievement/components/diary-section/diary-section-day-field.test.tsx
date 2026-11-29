import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DiarySection } from "../../../../../../../src/browser/components/page/achievement/components/diary-section/diary-section.tsx"
import type { DiarySectionModel } from "../../../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"

/** 日記の区画の、名前の題・できるようになったことの行・数の1行・吹き出しの段落だけを測る。日記は架空。 */

afterEach(() => {
  cleanup()
})

const NOOP = (): void => {}

const FIELDS = {
  kind: "shown",
  reviewedLabel: { kind: "shown", label: "振り返り [21:40]" },
  canOpenBook: true,
  bubble: {
    kind: "written",
    key: "2026-09-24-2026-09-24T21:40:00+09:00",
    paragraphs: ["架空の段落1。", "架空の段落2。"],
    revisionId: 1,
  },
  dayFields: {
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
} satisfies DiarySectionModel

const COUNT = {
  ...FIELDS,
  dayFields: { kind: "count", label: "この日に終えたタスク 2 件" },
} satisfies DiarySectionModel

function renderSection(
  diary: DiarySectionModel,
  onOpenAbility: (taskId: string) => void = NOOP,
): void {
  render(
    <DiarySection
      diary={diary}
      isFetching={false}
      writing={{ kind: "none" }}
      portrait={{ name: "架空の名前", portrait: { portraitUrl: undefined, altText: "" } }}
      reveal={false}
      onRevealed={NOOP}
      review={{
        label: "架空の名前と振り返る",
        availability: { kind: "available" },
        onReview: NOOP,
      }}
      onOpenDiaryBook={NOOP}
      onOpenAbility={onOpenAbility}
      reply={{ kind: "hidden" }}
    />,
  )
}

function follows(before: Node | null, after: Node | null): boolean {
  return (
    before !== null &&
    after !== null &&
    (before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  )
}

describe("DiarySection（この日の名前とできるようになったこと）", () => {
  it("名前の題 → できるようになったこと → 吹き出しの順に並び、数の1行は出ない", () => {
    renderSection(FIELDS)

    const title = screen.getByRole("heading", { name: "架空の日" })
    const abilities = screen.getByRole("region", { name: "できるようになったこと" })
    const bubble = screen.getByText("架空の段落1。")
    expect(follows(title, abilities)).toBe(true)
    expect(follows(abilities, bubble)).toBe(true)
    expect(screen.queryByText(/この日に終えたタスク/)).toBeNull()
    expect(screen.queryByText("終えたタスク")).toBeNull()
  })

  it("行は文と ID を出し、写した題は出さない。しおりの行だけに印と「」の理由", () => {
    renderSection(FIELDS)

    const rows = screen.getAllByRole("button", { name: /架空のできること/ })
    expect(rows.map((row) => row.dataset["bookmark"])).toEqual(["true", "false"])
    expect(rows[0]?.textContent).toContain("架空-1")
    expect(rows[0]?.textContent).toContain("しおり")
    expect(rows[0]?.querySelector("q")?.textContent).toBe("架空の理由")
    expect(rows[1]?.querySelector("q")).toBeNull()
    expect(rows[1]?.textContent).not.toContain("しおり")
    expect(screen.queryByText("架空の題1")).toBeNull()
  })

  it("行を押すと、その行のタスク ID で onOpenAbility が呼ばれる", () => {
    const opened: string[] = []
    renderSection(FIELDS, (taskId) => opened.push(taskId))

    screen.getByRole("button", { name: /架空のできること2/ }).click()
    expect(opened).toEqual(["架空-2"])
  })

  it("できるようになったことが空の日は、見出しごと出さない", () => {
    renderSection({ ...FIELDS, dayFields: { ...FIELDS.dayFields, abilities: [] } })

    expect(screen.getByRole("heading", { name: "架空の日" })).toBeDefined()
    expect(screen.queryByRole("region", { name: "できるようになったこと" })).toBeNull()
  })

  it("欄の無い日は、名前と行の代わりに吹き出しの下へ数の1行", () => {
    renderSection(COUNT)

    expect(screen.queryByRole("heading", { name: "架空の日" })).toBeNull()
    expect(screen.queryByRole("region", { name: "できるようになったこと" })).toBeNull()
    const count = screen.getByText("この日に終えたタスク 2 件")
    expect(follows(screen.getByText("架空の段落2。"), count)).toBe(true)
  })

  it("吹き出しは段落ごとに別の <p> に置く", () => {
    renderSection(FIELDS)

    const first = screen.getByText("架空の段落1。")
    const second = screen.getByText("架空の段落2。")
    expect([first.tagName, second.tagName]).toEqual(["P", "P"])
    expect(first).not.toBe(second)
    expect(first.parentElement).toBe(second.parentElement)
  })
})
