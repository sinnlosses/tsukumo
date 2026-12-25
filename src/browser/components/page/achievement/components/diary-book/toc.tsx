import type { ReactElement } from "react"

import type { DateKey } from "../../../../../../shared/diary/date-key.ts"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { DiaryBookTocMonth } from "../../hooks/use-diary-book.ts"
import styles from "./diary-book.module.css"
import { TOC_LABEL } from "./domain/toc-label.ts"

export function Toc(props: {
  readonly months: readonly DiaryBookTocMonth[]
  readonly onSelect: (date: DateKey) => void
}): ReactElement {
  return (
    <Surface
      tone="surface"
      space="none"
      radius="xl"
      shadow="none"
      className={styles["diary-book-toc-frame"]}
    >
      <div className={styles["diary-book-toc"]} role="dialog" aria-label={TOC_LABEL}>
        {props.months.length === 0 ? (
          <Text element="p" size="body" tone="ink-quiet" weight="inherit" className="">
            まだ日記が無い。
          </Text>
        ) : (
          props.months.map((month) => (
            <section key={month.heading} className={styles["diary-book-toc-month"]}>
              <Heading
                level={3}
                tone="ink"
                weight="bold"
                className={styles["diary-book-toc-heading"]}
              >
                {month.heading}
              </Heading>
              <ul className={styles["diary-book-toc-list"]}>
                {month.days.map((day) => (
                  <li key={day.date}>
                    <RowButton
                      hover="self"
                      className={styles["diary-book-toc-day"]}
                      onClick={() => {
                        props.onSelect(day.date)
                      }}
                    >
                      <span className={styles["diary-book-toc-date"]}>{day.label}</span>
                      {day.name !== undefined && (
                        <span className={styles["diary-book-toc-name"]}>{day.name}</span>
                      )}
                    </RowButton>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </Surface>
  )
}
