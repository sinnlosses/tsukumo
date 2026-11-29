import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DiarySection } from "../../../../../../../src/browser/components/page/achievement/components/diary-section/diary-section.tsx"
import type { DiaryWriterPortrait } from "../../../../../../../src/browser/components/page/achievement/domain/diary-writer.ts"
import type {
  DiarySectionBubble,
  DiarySectionModel,
} from "../../../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"

/** 日記の無い今日の誘いの枠と、塗りのボタンの見た目だけを測る。フィクスチャは架空の文。 */

afterEach(() => {
  cleanup()
})

const NOOP = (): void => {}

const PORTRAIT: DiaryWriterPortrait = {
  name: "架空の名前",
  portrait: { portraitUrl: undefined, altText: "架空の名前" },
}

function sectionWith(bubble: DiarySectionBubble): DiarySectionModel {
  return {
    kind: "shown",
    reviewedLabel: { kind: "none" },
    canOpenBook: false,
    bubble,
    dayFields: { kind: "count", label: "この日に終えたタスク 1 件" },
  }
}

function renderSection(bubble: DiarySectionBubble, onReview: () => void = NOOP): void {
  render(
    <DiarySection
      diary={sectionWith(bubble)}
      isFetching={false}
      writing={{ kind: "none" }}
      portrait={PORTRAIT}
      reveal={false}
      onRevealed={NOOP}
      review={{
        label: "架空の名前と振り返る",
        availability: { kind: "available" },
        onReview,
      }}
      onOpenDiaryBook={NOOP}
      onOpenAbility={NOOP}
      reply={{ kind: "hidden" }}
    />,
  )
}

const NUDGE: DiarySectionBubble = {
  kind: "nudge",
  lines: ["架空の誘いの1行目。", "架空の誘いの2行目。"],
}

describe("DiarySection（日記の無い今日の誘い）", () => {
  it("誘いの2行と、終えたタスクの数の1行が出る", () => {
    renderSection(NUDGE)
    expect(screen.getByText("架空の誘いの1行目。")).toBeDefined()
    expect(screen.getByText("架空の誘いの2行目。")).toBeDefined()
    expect(screen.getByText("この日に終えたタスク 1 件")).toBeDefined()
  })

  it("誘いのときだけボタンの顔が塗りに替わる", () => {
    renderSection(NUDGE)
    const nudged = screen.getByRole("button", { name: "架空の名前と振り返る" }).className
    cleanup()
    renderSection({ kind: "notes", notes: ["まだこの日の日記は無い。"] })
    const plain = screen.getByRole("button", { name: "架空の名前と振り返る" }).className
    expect(nudged).not.toBe(plain)
  })

  it("ボタンを押すと onReview が呼ばれる", () => {
    const onReview = vi.fn<() => void>()
    renderSection(NUDGE, onReview)
    fireEvent.click(screen.getByRole("button", { name: "架空の名前と振り返る" }))
    expect(onReview).toHaveBeenCalledTimes(1)
  })
})
