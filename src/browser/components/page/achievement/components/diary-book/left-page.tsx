// 見開きの左ページ。並びは画面設計の正典「日記帳の見開き」の左ページ。

import type { ReactElement } from "react"

import type { DiaryBookPage } from "../../hooks/use-diary-book.ts"
import { AbilityListing } from "./ability-listing.tsx"
import { Badges } from "./badge-list.tsx"
import { Bookmark } from "./bookmark.tsx"
import styles from "./diary-book.module.css"
import { TaskListing } from "./task-listing.tsx"

const DONE_HEADING = "この日に終えたこと"

export function LeftPage(props: {
  readonly page: Extract<DiaryBookPage, { readonly kind: "ready" }>
}): ReactElement {
  const { page } = props
  const { dayField, tasks } = page

  if (dayField.kind === "none") {
    return (
      <div className={styles["diary-book-left"]}>
        <Bookmark bookmark={page.bookmark} writerName={page.portraitName} />
        <TaskListing tasks={tasks} heading={DONE_HEADING} tone="plain" />
        {page.badges.length > 0 && <Badges badges={page.badges} />}
      </div>
    )
  }

  const otherCount = tasks.items.length + tasks.moreCount
  return (
    <div className={styles["diary-book-left"]}>
      <h2 className={styles["diary-book-day-name"]}>{dayField.name}</h2>
      <AbilityListing abilities={dayField.abilities} focusedTaskId={page.focusedTaskId} />
      <Bookmark bookmark={page.bookmark} writerName={page.portraitName} />
      {otherCount > 0 && (
        <TaskListing
          tasks={tasks}
          heading={`ほかに終えたこと（${String(otherCount)} 件）`}
          tone="folded"
        />
      )}
      {page.badges.length > 0 && <Badges badges={page.badges} />}
    </div>
  )
}
