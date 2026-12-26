// サイドバーのリポジトリの群1つ。見出しと、部屋・起動中・失敗・部屋の無い作業ツリー・レーンの行を並べる。
// 行の操作は行の鍵と一緒に `onRowAction` へ渡し、送っている語と答えは行の器の子の1行に出す。

import type { ReactElement } from "react"

import {
  RowMenu,
  SlotRow,
} from "../../../../frame/session-sidebar/components/session-row/session-row.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { PlusIcon } from "../../../../ui/icon/icon.tsx"
import type { MenuSection } from "../../../../ui/menu/menu.tsx"
import { SmallIconButton } from "../../../../ui/small-icon-button/small-icon-button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { type HubRowAction, type HubMenuSection, rowMenuOf } from "../../domain/hub-row-menu.ts"
import { type HubGroup, type HubRoom, type HubRow, hubRowKeyOf } from "../../domain/hub-snapshot.ts"
import { type HubWorktreeStates, worktreeStateText } from "../../domain/hub-worktree-state.ts"
import type { HubOperationModel, HubRowResult } from "../../hooks/use-hub-operation.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import { RoomRow } from "../room-row/room-row.tsx"
import styles from "./hub-sidebar.module.css"

export type HubSidebarGroupProps = {
  readonly group: HubGroup
  readonly roomOf: (port: number) => HubRoom | undefined
  readonly canBringToFront: boolean
  readonly page: HubPageModel
  readonly operations: HubOperationModel
  readonly worktreeStates: HubWorktreeStates
}

const OTHER_GROUP_LABEL = "ほかのディレクトリ"

const STARTING_LABEL = "起動中"

export function HubSidebarGroup(props: HubSidebarGroupProps): ReactElement {
  const { heading } = props.group
  const label = heading.kind === "repository" ? heading.name : OTHER_GROUP_LABEL
  return (
    <section aria-label={label}>
      <h2
        className={styles["group-head"]}
        {...(heading.kind === "repository" ? { title: heading.path } : {})}
      >
        <span className={styles["group-name"]}>{label}</span>
        <span className={styles["group-count"]}>{props.group.roomCount}部屋</span>
        {heading.kind === "repository" && (
          <span className={styles["group-add"]}>
            <SmallIconButton
              label={`${heading.name}に作業ツリーを作る`}
              tooltip="このリポジトリに作業ツリーを作る"
              onClick={() => {
                props.page.onInput({
                  kind: "dialog",
                  dialog: { kind: "add-room", start: { kind: "repository", path: heading.path } },
                })
              }}
            >
              <PlusIcon />
            </SmallIconButton>
          </span>
        )}
      </h2>
      <ol className={styles["sidebar-rows"]}>
        {props.group.rows.map((row) => {
          const rowKey = hubRowKeyOf(row)
          const result = props.operations.rowResults.get(rowKey)
          return (
            <li key={rowKey}>
              <GroupRow
                {...props}
                row={row}
                busy={result?.kind === "sending"}
                onAction={(action) => {
                  props.operations.onRowAction(rowKey, action)
                }}
              />
              {result !== undefined && result.text !== "" && <RowResult result={result} />}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

type GroupRowProps = Omit<HubSidebarGroupProps, "group"> & {
  readonly row: HubRow
  readonly busy: boolean
  readonly onAction: (action: HubRowAction) => void
}

function GroupRow(props: GroupRowProps): ReactElement {
  const { row } = props
  const room = row.kind === "room" ? props.roomOf(row.port) : undefined
  const menu = menuOf(rowMenuOf(row, room, props.canBringToFront), props.onAction)
  switch (row.kind) {
    case "room":
      return room === undefined ? (
        <></>
      ) : (
        <RoomRow
          room={room}
          page={props.page}
          worktreeState={
            row.worktree === undefined
              ? ""
              : worktreeStateText(props.worktreeStates, row.worktree.path)
          }
          menu={menu}
          busy={props.busy}
        />
      )
    case "starting":
      return (
        <SlotRow
          name={row.name}
          status="starting"
          label={STARTING_LABEL}
          note={row.note}
          cwd={row.cwd}
          menu={menu}
          busy={props.busy}
        />
      )
    case "failed":
      return (
        <SlotRow
          name={row.name}
          status="failed"
          label={row.label}
          note={row.note}
          cwd={row.cwd}
          menu={menu}
          busy={props.busy}
          onOpenLog={() => {
            props.onAction({ kind: "child", operation: "log", child: row.child, room: "none" })
          }}
        />
      )
    case "roomless":
      return (
        <RoomlessRow
          row={row}
          worktreeStates={props.worktreeStates}
          menu={menu}
          busy={props.busy}
          onStart={() => {
            props.onAction({ kind: "start-worktree", path: row.worktree.path })
          }}
        />
      )
    case "lane":
      return <LaneRow row={row} />
  }
}

/**
 * 枠の無い行に、破線の丸の印・作業ツリー名・「部屋なし」と様子・「起こす」を並べる。パスは title で読む。
 * ⋯ は削除の項目があるときだけ持つ。
 */
function RoomlessRow(props: {
  readonly row: Extract<HubRow, { readonly kind: "roomless" }>
  readonly worktreeStates: HubWorktreeStates
  readonly menu: readonly MenuSection[]
  readonly busy: boolean
  readonly onStart: () => void
}): ReactElement {
  const { worktree, branch } = props.row
  const stateText = worktreeStateText(props.worktreeStates, worktree.path)
  return (
    <div
      className={styles["roomless-row"]}
      data-menu-host={props.menu.length > 0}
      title={worktree.path}
    >
      <span className={styles["free-mark"]} aria-hidden="true" />
      <span className={styles["roomless-text"]}>
        <span className={styles["roomless-name"]}>{worktree.name}</span>
        <span className={styles["roomless-note"]}>
          部屋なし{branch === undefined ? "" : ` ・ ${branch}`}
        </span>
        {stateText !== "" && <span className={styles["worktree-state"]}>{stateText}</span>}
      </span>
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={props.busy}
        disclosure={{ kind: "none" }}
        ariaLabel={`${worktree.name}で部屋を起こす`}
        className={styles["worktree-start"]}
        onClick={props.onStart}
      >
        起こす
      </Button>
      <RowMenu label={`${worktree.name}の操作`} sections={props.menu} busy={props.busy} />
    </div>
  )
}

/** 持ち主が tw の作業ツリー。操作を持たない。着手の記録が無いレーンには「解放待ち」を添える。 */
function LaneRow(props: {
  readonly row: Extract<HubRow, { readonly kind: "lane" }>
}): ReactElement {
  const { row } = props
  const notes = [...(row.leftover ? ["解放待ち"] : []), "tw が管理"].join("・")
  return (
    <div className={styles["lane-row"]} title={row.path}>
      ↳ <span className={styles["lane-task"]}>{row.task}</span>{" "}
      <span className={styles["lane-note"]}>
        {row.name}・{notes}
      </span>
    </div>
  )
}

/** 送っている語・断られた理由・ログの答えの1行。断られた理由だけ失敗の色にする。 */
function RowResult(props: { readonly result: HubRowResult }): ReactElement {
  const { result } = props
  return (
    <div className={styles["row-result"]} role="status">
      <Text
        element="span"
        size="inherit"
        tone={result.kind === "replied" && result.tone === "refused" ? "state-ng" : "ink-quiet"}
        weight="inherit"
        className=""
      >
        {result.text}
      </Text>
    </div>
  )
}

function menuOf(
  sections: readonly HubMenuSection[],
  onAction: (action: HubRowAction) => void,
): readonly MenuSection[] {
  return sections.map((section) => ({
    kind: "section",
    key: section.title,
    title: section.title,
    items: section.items.map((item) => ({
      key: item.label,
      label: item.label,
      tone: item.tone,
      disabled: false,
      ...(item.shortcut !== undefined && { shortcut: item.shortcut }),
      onSelect: () => {
        onAction(item.action)
      },
    })),
  }))
}
