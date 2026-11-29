// 見開きの左ページの「できるようになったこと」。行は読むだけで押せない（見開きの中ではタスクのモーダルが見えないため）。
// 文・ID・写した題を出し、しおりのタスクの行は印と理由を添える。成果の画面で押して開いた行は `data-focused` で見分ける。

import type { ReactElement } from "react"

import type { DiaryAbilityRow } from "../../domain/diary-day-field.ts"
import styles from "./diary-book.module.css"

const ABILITY_HEADING = "できるようになったこと"

export function AbilityListing(props: {
  readonly abilities: readonly DiaryAbilityRow[]
  readonly focusedTaskId?: string
}): ReactElement | undefined {
  if (props.abilities.length === 0) {
    return undefined
  }

  return (
    <section aria-label={ABILITY_HEADING} className={styles["diary-book-abilities"]}>
      <p className={styles["diary-book-abilities-heading"]}>{ABILITY_HEADING}</p>
      <ul className={styles["diary-book-ability-list"]}>
        {props.abilities.map((ability) => (
          <li
            key={ability.taskId}
            className={styles["diary-book-ability"]}
            data-bookmark={ability.bookmark.kind === "placed"}
            data-focused={ability.taskId === props.focusedTaskId}
          >
            <span className={styles["diary-book-ability-text"]}>{ability.text}</span>
            <span className={styles["diary-book-ability-meta"]}>
              {ability.bookmark.kind === "placed" && (
                <span className={styles["diary-book-ability-mark"]}>しおり</span>
              )}
              <span className={styles["diary-book-ability-id"]}>{ability.taskId}</span>
              <span className={styles["diary-book-ability-summary"]}>{ability.summary}</span>
              {ability.bookmark.kind === "placed" && (
                <q className={styles["diary-book-ability-reason"]}>{ability.bookmark.reason}</q>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
