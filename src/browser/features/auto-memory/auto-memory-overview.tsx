// 記憶の概要。最近の更新・種類ごとの件数（押せない）・索引に無いファイルの畳みを出し、探しているあいだは当たった行だけを出す。
// 届く前と unavailable は骨組み、not-loaded と空はそれを言う1行。
// 区画の枠と見出しは置く側の持ち物で、ここは中身だけを描く。

import type { ReactElement, ReactNode, RefObject } from "react"

import type { AutoMemoryEntry } from "../../../shared/auto-memory/auto-memory.ts"
import { Badge } from "../../components/ui/badge/badge.tsx"
import { Button } from "../../components/ui/button/button.tsx"
import { ChevronRightIcon } from "../../components/ui/icon/icon.tsx"
import { Skeleton } from "../../components/ui/skeleton/skeleton.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import styles from "./auto-memory-overview.module.css"
import { AutoMemoryRow } from "./components/auto-memory-row.tsx"
import {
  AUTO_MEMORY_UNINDEXED_HEAD_DOM_ID,
  autoMemoryRowDomId,
} from "./domain/auto-memory-row-dom-id.ts"
import type { AutoMemoryOverviewModel } from "./use-auto-memory-overview-model.ts"

const SKELETON_WIDTHS = ["88%", "72%", "80%"] as const

export function AutoMemoryOverview(props: {
  readonly model: AutoMemoryOverviewModel
  readonly rootRef: RefObject<HTMLDivElement | null>
}): ReactElement {
  const { model, rootRef } = props
  const { overview } = model
  switch (overview.kind) {
    case "pending":
      return (
        <div role="status" aria-label="記憶を読み込み中" className={styles["auto-memory-skeleton"]}>
          {SKELETON_WIDTHS.map((width) => (
            <Skeleton key={width} className={styles["auto-memory-skeleton-bar"]} style={{ width }}>
              {undefined}
            </Skeleton>
          ))}
        </div>
      )
    case "not-loaded":
      return <OverviewNote>このセッションでは自動の記憶が読み込まれていない</OverviewNote>
    case "empty":
      return <OverviewNote>まだ記憶は無い</OverviewNote>
    case "search":
      return (
        <div
          ref={rootRef}
          id={model.listId}
          onKeyDown={model.onListKeyDown}
          onFocus={model.onListFocus}
          onBlur={model.onListBlur}
        >
          {overview.matches.length === 0 && (
            <OverviewNote>{`『${overview.query}』に当たる記憶は無い（名前・説明を探した）`}</OverviewNote>
          )}
          <RowList entries={overview.matches} model={model} />
        </div>
      )
    case "browse":
      return (
        <div
          ref={rootRef}
          id={model.listId}
          className={styles["auto-memory-overview"]}
          onKeyDown={model.onListKeyDown}
          onFocus={model.onListFocus}
          onBlur={model.onListBlur}
        >
          {overview.recent.length > 0 && (
            <OverviewGroup
              id="auto-memory-recent-head"
              label="最近の更新"
              count={overview.recent.length}
            >
              <RowList entries={overview.recent} model={model} />
            </OverviewGroup>
          )}
          <OverviewGroup id="auto-memory-type-head" label="種類" count={overview.count}>
            <ul className={styles["auto-memory-type-list"]}>
              {overview.types.map((type) => (
                <li key={type.label}>
                  <Badge tone="neutral" className={styles["auto-memory-type"]}>
                    {`${type.label} ${String(type.count)}`}
                  </Badge>
                </li>
              ))}
            </ul>
          </OverviewGroup>
          {overview.unindexed.length > 0 && (
            <section
              className={styles["auto-memory-group"]}
              aria-labelledby={AUTO_MEMORY_UNINDEXED_HEAD_DOM_ID}
            >
              <Button
                variant="fold-head"
                size="label"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "expander", expanded: model.unindexedOpen }}
                id={AUTO_MEMORY_UNINDEXED_HEAD_DOM_ID}
                tabIndex={model.tabIndexOf(AUTO_MEMORY_UNINDEXED_HEAD_DOM_ID)}
                ariaLabel={`索引に無いファイル ${String(overview.unindexed.length)}`}
                className={styles["auto-memory-fold"]}
                onClick={model.onToggleUnindexed}
              >
                <span className={styles["auto-memory-fold-chevron"]}>
                  <ChevronRightIcon />
                </span>
                索引に無いファイル
                <span className={styles["auto-memory-group-count"]}>
                  {overview.unindexed.length}
                </span>
              </Button>
              {model.unindexedOpen && <RowList entries={overview.unindexed} model={model} />}
            </section>
          )}
        </div>
      )
  }
}

function OverviewNote(props: { readonly children: string }): ReactElement {
  return (
    <Text
      element="p"
      size="inherit"
      tone="ink-quiet"
      weight="inherit"
      className={styles["auto-memory-note"]}
    >
      {props.children}
    </Text>
  )
}

function OverviewGroup(props: {
  readonly id: string
  readonly label: string
  readonly count: number
  readonly children: ReactNode
}): ReactElement {
  return (
    <section className={styles["auto-memory-group"]} aria-labelledby={props.id}>
      <h3 id={props.id} className={styles["auto-memory-group-head"]}>
        {props.label}
        <span className={styles["auto-memory-group-count"]}>{props.count}</span>
      </h3>
      {props.children}
    </section>
  )
}

function RowList(props: {
  readonly entries: readonly AutoMemoryEntry[]
  readonly model: AutoMemoryOverviewModel
}): ReactElement {
  const { model } = props
  return (
    <ul className={styles["auto-memory-row-list"]}>
      {props.entries.map((entry) => (
        <AutoMemoryRow
          key={entry.fileName}
          entry={entry}
          timeZone={model.timeZone}
          tabIndex={model.tabIndexOf(autoMemoryRowDomId(entry.fileName))}
          active={model.activeFileName === entry.fileName}
          open={model.openFileName === entry.fileName}
          onOpen={model.onOpenRow}
        />
      ))}
    </ul>
  )
}
