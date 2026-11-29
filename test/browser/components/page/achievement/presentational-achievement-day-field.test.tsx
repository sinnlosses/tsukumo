import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { DiarySectionModel } from "../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"
import {
  PresentationalAchievement,
  type PresentationalAchievementProps,
} from "../../../../../src/browser/components/page/achievement/presentational-achievement.tsx"
import type { DailyDiaryStatus } from "../../../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../../../fixture/character.ts"
import { dateKey } from "../../../../fixture/date-key.ts"

/** しおりを溶かした日にしおりの区画を出さないことと、行を押したときに日記帳を開く口へつながることだけを測る。日記は架空。 */

afterEach(() => {
  cleanup()
})

const NOOP = (): void => {}
const NOOP_DATE = (_date: string): void => {}

const WRITTEN: DailyDiaryStatus = {
  kind: "written",
  diary: {
    version: 1,
    date: dateKey("2026-09-24"),
    dayName: "架空の日",
    abilities: [{ taskId: "架空-1", text: "架空のできること", summary: "架空の題1" }],
    paragraphs: [
      {
        writtenAt: "2026-09-24T21:40:00+09:00",
        body: "架空の本文。",
        expression: "proud",
        writer: { pack: characterPackName("fixture"), name: "架空の名前" },
      },
    ],
    bookmark: { kind: "placed", taskId: "架空-1", summary: "架空の題1", reason: "架空の理由" },
  },
}

function sectionWith(bookmarkMelted: boolean): DiarySectionModel {
  return {
    kind: "shown",
    reviewedLabel: { kind: "none" },
    canOpenBook: true,
    bubble: { kind: "written", key: "k", paragraphs: ["架空の本文。"], revisionId: 1 },
    dayFields: {
      kind: "fields",
      name: "架空の日",
      abilities: [
        {
          taskId: "架空-1",
          text: "架空のできること",
          summary: "架空の題1",
          bookmark: bookmarkMelted ? { kind: "placed", reason: "架空の理由" } : { kind: "none" },
        },
      ],
      bookmarkMelted,
    },
  }
}

function renderScreen(
  diarySection: DiarySectionModel,
  onOpenDiaryBook: PresentationalAchievementProps["onOpenDiaryBook"] = NOOP,
): void {
  const props: PresentationalAchievementProps = {
    view: {
      kind: "ready",
      doneTasks: [{ id: "架空-1", summary: "架空の題1" }],
      graduations: [],
      milestones: [],
      diary: WRITTEN,
    },
    daySwitch: { kind: "known", date: dateKey("2026-09-24"), today: dateKey("2026-09-24") },
    diarySection,
    isFetching: false,
    onPreviousDay: NOOP,
    onNextDay: NOOP,
    onToday: NOOP,
    onSelectDate: NOOP_DATE,
    review: { label: "架空の名前と振り返る", availability: { kind: "available" }, onReview: NOOP },
    writing: { kind: "none" },
    diaryPortrait: { name: "架空の名前", portrait: { portraitUrl: undefined, altText: "" } },
    diaryReveal: false,
    onDiaryRevealed: NOOP,
    calendar: { kind: "loading" },
    onOpenDiaryBook,
    diaryBook: {
      open: false,
      openNote: "",
      dialogLabel: "つくもの日記帳",
      page: { kind: "loading" },
      previous: undefined,
      next: undefined,
      toc: { open: false, months: [] },
      onOpenFromDiarySection: NOOP,
      onPrevious: NOOP,
      onNext: NOOP,
      onToggleToc: NOOP,
      onSelectTocDate: NOOP_DATE,
      onClose: NOOP,
    },
    diaryReply: { kind: "hidden" },
  }
  render(<PresentationalAchievement {...props} />)
}

describe("PresentationalAchievement（しおりを溶かす）", () => {
  it("しおりのタスクが行に入る日は、しおりの区画を出さない", () => {
    renderScreen(sectionWith(true))
    expect(screen.queryByRole("region", { name: "この日のいちばん" })).toBeNull()
  })

  it("入らない日は、しおりの区画を今のまま出す", () => {
    renderScreen(sectionWith(false))
    expect(screen.getByRole("region", { name: "この日のいちばん" })).toBeDefined()
  })

  it("行を押すとその行のタスク ID で、「日記帳で読む」は ID なしで日記帳を開く", () => {
    const opened: (string | undefined)[] = []
    renderScreen(sectionWith(true), (taskId) => opened.push(taskId))

    screen.getByRole("button", { name: /架空のできること/ }).click()
    screen.getByRole("button", { name: "日記帳で読む" }).click()
    expect(opened).toEqual(["架空-1", undefined])
  })
})
