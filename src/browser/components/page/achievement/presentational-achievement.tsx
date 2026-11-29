// 成果の画面の器。

import type { ReactElement } from "react"

import { Heading } from "../../ui/heading/heading.tsx"
import { Text } from "../../ui/text/text.tsx"
import styles from "./achievement.module.css"
import { BookmarkSection } from "./components/bookmark-section/bookmark-section.tsx"
import { DaySwitch } from "./components/day-switch/day-switch.tsx"
import { DiaryBook } from "./components/diary-book/diary-book.tsx"
import { DiarySection } from "./components/diary-section/diary-section.tsx"
import { LanternCalendar } from "./components/lantern-calendar/lantern-calendar.tsx"
import { SurpriseSection } from "./components/surprise-section/surprise-section.tsx"
import type { AchievementCalendarView } from "./hooks/use-achievement-calendar.ts"
import type { UseAchievementResult } from "./hooks/use-achievement.ts"
import type { DiaryBookModel } from "./hooks/use-diary-book.ts"
import type { DiaryReplyModel } from "./hooks/use-diary-reply.ts"

const UNAVAILABLE_NOTE = "このディレクトリでは成果を数えられない（Beads の課題が読めない）"

export type PresentationalAchievementProps = UseAchievementResult & {
  readonly calendar: AchievementCalendarView
  /** 日記の区画の「日記帳で読む」と、できるようになったことの行（その行のタスク ID を渡す）。 */
  readonly onOpenDiaryBook: (taskId?: string) => void
  readonly diaryBook: DiaryBookModel
  readonly diaryReply: DiaryReplyModel
}

export function PresentationalAchievement(props: PresentationalAchievementProps): ReactElement {
  if (props.view.kind === "unavailable") {
    return (
      <>
        <div className={styles["achievement"]}>
          <Heading level={1} size="heading" tone="ink" weight="normal" className="">
            成果
          </Heading>
          <Text element="p" size="body" tone="ink-quiet" weight="inherit" className="">
            {UNAVAILABLE_NOTE}
          </Text>
        </div>
        <DiaryBook {...props.diaryBook} />
      </>
    )
  }

  const viewedDate = props.daySwitch.kind === "known" ? props.daySwitch.date : undefined
  const bookmarkMelted =
    props.diarySection.kind === "shown" &&
    props.diarySection.dayFields.kind === "fields" &&
    props.diarySection.dayFields.bookmarkMelted

  return (
    <>
      <div className={styles["achievement"]}>
        <DaySwitch
          daySwitch={props.daySwitch}
          onPreviousDay={props.onPreviousDay}
          onNextDay={props.onNextDay}
          onToday={props.onToday}
        />
        <LanternCalendar
          calendar={props.calendar}
          viewedDate={viewedDate}
          onSelectDate={props.onSelectDate}
        />
        <DiarySection
          diary={props.diarySection}
          isFetching={props.isFetching}
          writing={props.writing}
          portrait={props.diaryPortrait}
          reveal={props.diaryReveal}
          onRevealed={props.onDiaryRevealed}
          review={props.review}
          onOpenDiaryBook={() => {
            props.onOpenDiaryBook()
          }}
          onOpenAbility={props.onOpenDiaryBook}
          reply={props.diaryReply}
        />
        {props.view.kind === "ready" && !bookmarkMelted && (
          <BookmarkSection
            bookmark={
              props.view.diary.kind === "written" ? props.view.diary.diary.bookmark : undefined
            }
            writerName={props.diaryPortrait.name}
          />
        )}
        {props.view.kind === "ready" && (
          <SurpriseSection
            graduations={props.view.graduations}
            milestones={props.view.milestones}
          />
        )}
      </div>
      <DiaryBook {...props.diaryBook} />
    </>
  )
}
