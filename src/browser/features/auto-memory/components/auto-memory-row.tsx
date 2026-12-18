// 記憶の概要の行1件。行全体が1つのボタンで、押すとサイドシートに記憶の面が開く（狭い画面では記憶の一覧モード）。
// 1段目は種類の札と題、2段目は更新日（月-日）と説明。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { AutoMemoryEntry } from "../../../../shared/auto-memory/auto-memory.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { focusPressedOpener } from "../../../utils/focus-return.ts"
import { autoMemoryTypeLabel, autoMemoryUpdatedOn } from "../domain/auto-memory-overview.ts"
import { AUTO_MEMORY_SHEET_DOM_ID, autoMemoryRowDomId } from "../domain/auto-memory-row-dom-id.ts"
import styles from "./auto-memory-row.module.css"

export function AutoMemoryRow(props: {
  readonly entry: AutoMemoryEntry
  readonly timeZone: string
  /** 止まり場所の群で、Tab で止まる行か。 */
  readonly tabIndex: 0 | -1
  /** 探す欄の ↑↓ で選んでいる行。 */
  readonly active: boolean
  /** サイドシートで開いている行。 */
  readonly open: boolean
  readonly onOpen: (fileName: string) => void
}): ReactElement {
  const { entry, open } = props
  const monthDay = autoMemoryUpdatedOn(entry, props.timeZone).slice("YYYY-".length)
  return (
    <li>
      <button
        type="button"
        id={autoMemoryRowDomId(entry.fileName)}
        tabIndex={props.tabIndex}
        aria-expanded={open}
        aria-controls={open ? AUTO_MEMORY_SHEET_DOM_ID : undefined}
        aria-selected={props.active ? true : undefined}
        ref={props.active ? scrollIntoNearest : undefined}
        className={clsx(
          styles["auto-memory-row"],
          props.active && styles["auto-memory-row-active"],
        )}
        onClick={(event) => {
          focusPressedOpener(event.currentTarget)
          props.onOpen(entry.fileName)
        }}
      >
        <span className={styles["auto-memory-row-head"]}>
          <Badge tone="neutral" className={styles["auto-memory-row-type"]}>
            {autoMemoryTypeLabel(entry.type)}
          </Badge>
          <span className={styles["auto-memory-row-title"]}>{entry.title}</span>
        </span>
        <span className={styles["auto-memory-row-meta"]}>
          {entry.description === undefined ? monthDay : `${monthDay} · ${entry.description}`}
        </span>
      </button>
    </li>
  )
}

/** 選んだ行に付けたときだけ呼ばれるよう、モジュールの関数にして参照を変えない。 */
function scrollIntoNearest(element: HTMLButtonElement | null): void {
  element?.scrollIntoView({ block: "nearest" })
}
