// 記憶の一覧モードの中身だけ。フックも算出も持たず、受け取った値と呼び先をそのまま置く。
// 箱・頭・↑↓ を受ける枠は `BoardDialog` が持つ。頼む口は無い。
// 右の欄は選んだ記憶ごとに作り直す（前の記憶で転がした位置を持ち越さない）。

import type { ReactElement } from "react"

import { ActionBand } from "../../components/ui/action-band/action-band.tsx"
import { BoardDialog, BoardFilterBar } from "../../components/ui/board-dialog/board-dialog.tsx"
import { KeyHint } from "../../components/ui/key-hint/key-hint.tsx"
import { Skeleton } from "../../components/ui/skeleton/skeleton.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import {
  AutoMemoryArticle,
  type AutoMemoryBodyRenderer,
} from "./components/auto-memory-article.tsx"
import { AutoMemoryBoardTable } from "./components/auto-memory-board-table.tsx"
import styles from "./components/auto-memory-board.module.css"
import type { AutoMemoryBoardModel } from "./hooks/use-auto-memory-board.ts"

const DETAIL_TITLE_ID = "auto-memory-board-detail-title"

const SKELETON_WIDTHS = ["88%", "72%", "80%"] as const

const KEYS = [
  { keys: "↑↓", label: "選ぶ" },
  { keys: "Esc", label: "閉じる" },
]

export function PresentationalAutoMemoryBoard({
  frameRef,
  ...props
}: AutoMemoryBoardModel & { readonly Body: AutoMemoryBodyRenderer }): ReactElement {
  const { content } = props
  return (
    <BoardDialog
      open={props.open}
      title="記憶"
      listed={
        content.kind === "known"
          ? {
              kind: "some",
              total: content.total,
              search: {
                label: "記憶を探す",
                placeholder: "名前・説明で探す",
                query: content.query,
                listId: content.listId,
                activeOptionId: content.activeOptionId,
                onQueryChange: props.onQueryChange,
                onKeyDown: props.onSearchKeyDown,
              },
            }
          : { kind: "none" }
      }
      frameRef={frameRef}
      onKeyDown={props.onKeyDown}
      onClose={props.onClose}
    >
      {content.kind === "pending" && (
        <div
          role="status"
          aria-label="記憶を読み込み中"
          className={styles["auto-memory-board-skeleton"]}
        >
          {SKELETON_WIDTHS.map((width) => (
            <Skeleton
              key={width}
              className={styles["auto-memory-board-skeleton-bar"]}
              style={{ width }}
            >
              {undefined}
            </Skeleton>
          ))}
        </div>
      )}
      {content.kind === "not-loaded" && (
        <BoardNote>このセッションでは自動の記憶が読み込まれていない</BoardNote>
      )}
      {content.kind === "empty" && <BoardNote>まだ記憶は無い</BoardNote>}
      {content.kind === "known" && (
        <>
          <BoardFilterBar
            label="種類で絞る"
            value={content.filter}
            items={content.chips.map((chip) => ({
              value: chip.filter,
              label: chip.label,
              count: chip.count,
            }))}
            onChange={props.onFilter}
          />
          <div className={styles["auto-memory-board-columns"]}>
            <div className={styles["auto-memory-board-list-column"]}>
              <AutoMemoryBoardTable
                listId={content.listId}
                groups={content.groups}
                timeZone={content.timeZone}
                onSelect={props.onSelect}
              />
            </div>
            <div className={styles["auto-memory-board-detail-column"]}>
              {content.article !== undefined && (
                <AutoMemoryArticle
                  key={content.article.entry.fileName}
                  article={content.article}
                  titleId={DETAIL_TITLE_ID}
                  Body={props.Body}
                />
              )}
            </div>
          </div>
          <ActionBand>
            <KeyHint keys={KEYS} />
            <span className={styles["auto-memory-board-band-note"]}>Claude Code が書いた記憶</span>
          </ActionBand>
        </>
      )}
    </BoardDialog>
  )
}

function BoardNote(props: { readonly children: string }): ReactElement {
  return (
    <Text
      element="p"
      size="secondary"
      tone="ink-quiet"
      weight="inherit"
      className={styles["auto-memory-board-message"]}
    >
      {props.children}
    </Text>
  )
}
