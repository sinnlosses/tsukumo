// 記憶の一覧モードの表（`role="listbox"`）。1行1件で、列は種類・名前・説明・更新（月-日）。
// 行は索引にある記憶と索引に無いファイルの区切り（`role="group"`）に分けて置き、列の見出しの行は読み上げない。
// 列は CSS の grid と `subgrid` でそろえる（`<table>` にすると listbox の型で読めない）。

import type { ReactElement } from "react"

import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import type { AutoMemoryBoardGroup, AutoMemoryBoardRow } from "../domain/auto-memory-board.ts"
import { autoMemoryTypeLabel, autoMemoryUpdatedOn } from "../domain/auto-memory-overview.ts"
import styles from "./auto-memory-board.module.css"

const GROUP_LABEL = {
  indexed: "索引（MEMORY.md）の順",
  unindexed: "索引に無いファイル",
} satisfies Record<AutoMemoryBoardGroup["kind"], string>

export function AutoMemoryBoardTable(props: {
  readonly listId: string
  readonly groups: readonly AutoMemoryBoardGroup[]
  /** 行の更新日を読むタイムゾーン。 */
  readonly timeZone: string
  readonly onSelect: (fileName: string) => void
}): ReactElement {
  return (
    <div className={styles["auto-memory-board-list-scroll"]}>
      <div
        id={props.listId}
        role="listbox"
        aria-label="記憶"
        className={styles["auto-memory-board-table"]}
      >
        <div className={styles["auto-memory-board-table-head"]} aria-hidden="true">
          <span>種類</span>
          <span>名前</span>
          <span>説明</span>
          <span>更新</span>
        </div>
        {props.groups.map((group) => (
          <div
            key={group.kind}
            role="group"
            aria-label={`${GROUP_LABEL[group.kind]} ${String(group.rows.length)}`}
            className={styles["auto-memory-board-group"]}
          >
            <span className={styles["auto-memory-board-group-head"]} aria-hidden="true">
              {GROUP_LABEL[group.kind]}
              <span className={styles["auto-memory-board-group-count"]}>
                {String(group.rows.length)}
              </span>
            </span>
            {group.rows.map((row) => (
              <AutoMemoryBoardOption
                key={row.entry.fileName}
                row={row}
                timeZone={props.timeZone}
                onSelect={props.onSelect}
              />
            ))}
          </div>
        ))}
      </div>
      {props.groups.length === 0 && (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["auto-memory-board-message"]}
        >
          当てはまる記憶は無い
        </Text>
      )}
    </div>
  )
}

/** 名前は種類・名前・説明・更新日の順に読める。行を押すと選ぶだけ。 */
function AutoMemoryBoardOption(props: {
  readonly row: AutoMemoryBoardRow
  readonly timeZone: string
  readonly onSelect: (fileName: string) => void
}): ReactElement {
  const { row } = props
  const { entry } = row
  return (
    <div
      id={row.optionId}
      role="option"
      aria-selected={row.selected}
      ref={row.selected ? scrollIntoNearest : undefined}
      className={styles["auto-memory-board-option"]}
      onClick={() => props.onSelect(entry.fileName)}
    >
      <span>
        <Badge tone="neutral" className={styles["auto-memory-board-type"]}>
          {autoMemoryTypeLabel(entry.type)}
        </Badge>
      </span>
      <span className={styles["auto-memory-board-cell-title"]}>
        <span className={styles["auto-memory-board-option-title"]}>{entry.title}</span>
        {row.outOfFilter && (
          <span className={styles["auto-memory-board-option-out-of-filter"]}>絞り込みの外</span>
        )}
      </span>
      <span className={styles["auto-memory-board-option-description"]}>
        {entry.description ?? ""}
      </span>
      <span className={styles["auto-memory-board-option-updated"]}>
        {autoMemoryUpdatedOn(entry, props.timeZone).slice("YYYY-".length)}
      </span>
    </div>
  )
}

/**
 * 選んだ行を一覧の内側で見える位置まで送る（↑↓ で画面の外の行へ移ったとき）。
 * 選ばれた行に付けたときだけ呼ばれるよう、モジュールの関数にして参照を変えない。
 */
function scrollIntoNearest(element: HTMLDivElement | null): void {
  element?.scrollIntoView({ block: "nearest" })
}
