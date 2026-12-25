// 日記の区画の「できるようになったこと」。行全体が押せて、押すとその日の見開きが開く。
// 写した題は出さない（見開きにだけ出す）。しおりのタスクの行は、しおりの印と理由を添える。

import type { ReactElement } from "react"

import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import type { DiaryAbilityRow } from "../../domain/diary-day-field.ts"
import styles from "./ability-list.module.css"

const ABILITY_HEADING = "できるようになったこと"

export function AbilityList(props: {
  readonly abilities: readonly DiaryAbilityRow[]
  readonly onOpenAbility: (taskId: string) => void
}): ReactElement | undefined {
  if (props.abilities.length === 0) {
    return undefined
  }

  return (
    <section aria-label={ABILITY_HEADING} className={styles["achievement-abilities"]}>
      <p className={styles["achievement-abilities-heading"]}>{ABILITY_HEADING}</p>
      <ul className={styles["achievement-ability-list"]}>
        {props.abilities.map((ability) => (
          <li key={ability.taskId}>
            <RowButton
              hover="self"
              className={styles["achievement-ability"]}
              attributes={{
                "data-bookmark": ability.bookmark.kind === "placed" ? "true" : "false",
              }}
              onClick={() => {
                props.onOpenAbility(ability.taskId)
              }}
            >
              <span className={styles["achievement-ability-text"]}>{ability.text}</span>
              <span className={styles["achievement-ability-meta"]}>
                {ability.bookmark.kind === "placed" && (
                  <span className={styles["achievement-ability-mark"]}>しおり</span>
                )}
                <span className={styles["achievement-ability-id"]}>{ability.taskId}</span>
                {ability.bookmark.kind === "placed" && (
                  <q className={styles["achievement-ability-reason"]}>{ability.bookmark.reason}</q>
                )}
              </span>
              <span className={styles["achievement-ability-chevron"]} aria-hidden="true">
                ›
              </span>
            </RowButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
