// サイドバーのリポジトリの群1つ。見出しと、部屋・起動中・失敗・部屋の無い作業ツリー・レーンの行を並べる。

import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { PlusIcon } from "../../../../ui/icon/icon.tsx"
import { SmallIconButton } from "../../../../ui/small-icon-button/small-icon-button.tsx"
import type { HubRoom, HubSnapshot } from "../../domain/hub-snapshot.ts"
import { type HubWorktreeStates, worktreeStateText } from "../../domain/hub-worktree-state.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import { RoomRow, SlotRow } from "../room-row/room-row.tsx"
import styles from "./hub-sidebar.module.css"

type HubGroup = HubSnapshot["groups"][number]

type HubRow = HubGroup["rows"][number]

export type HubSidebarGroupProps = {
  readonly group: HubGroup
  readonly roomOf: (port: number) => HubRoom | undefined
  readonly page: HubPageModel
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
              onClick={unwiredAction}
            >
              <PlusIcon />
            </SmallIconButton>
          </span>
        )}
      </h2>
      <ol className={styles["sidebar-rows"]}>
        {props.group.rows.map((row) => (
          <li key={rowKeyOf(row)}>
            <GroupRow
              row={row}
              roomOf={props.roomOf}
              page={props.page}
              worktreeStates={props.worktreeStates}
            />
          </li>
        ))}
      </ol>
    </section>
  )
}

function GroupRow(
  props: Omit<HubSidebarGroupProps, "group"> & { readonly row: HubRow },
): ReactElement {
  const { row } = props
  switch (row.kind) {
    case "room": {
      const room = props.roomOf(row.port)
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
        />
      )
    }
    case "starting":
      return (
        <SlotRow
          name={row.name}
          status="starting"
          label={STARTING_LABEL}
          note={row.note}
          cwd={row.cwd}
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
          onOpenLog={unwiredAction}
        />
      )
    case "roomless":
      return <RoomlessRow row={row} worktreeStates={props.worktreeStates} />
    case "lane":
      return <LaneRow row={row} />
  }
}

/** 枠の無い1行に、破線の丸の印・作業ツリー名・「部屋なし」と様子・「起こす」を並べる。全文はパスと様子をつないだ title で読む。 */
function RoomlessRow(props: {
  readonly row: Extract<HubRow, { readonly kind: "roomless" }>
  readonly worktreeStates: HubWorktreeStates
}): ReactElement {
  const { worktree, branch } = props.row
  const stateText = worktreeStateText(props.worktreeStates, worktree.path)
  return (
    <div
      className={styles["roomless-row"]}
      title={stateText === "" ? worktree.path : `${worktree.path}・${stateText}`}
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
        disabled={false}
        disclosure={{ kind: "none" }}
        ariaLabel={`${worktree.name}で部屋を起こす`}
        className={styles["worktree-start"]}
        onClick={unwiredAction}
      >
        起こす
      </Button>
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

function rowKeyOf(row: HubRow): string {
  switch (row.kind) {
    case "room":
      return `room-${String(row.port)}`
    case "starting":
    case "failed":
      return `child-${String(row.child)}`
    case "roomless":
      return `roomless-${row.worktree.path}`
    case "lane":
      return `lane-${row.path}`
  }
}

/** 押しても何も送らない。送り先は ADR 0163「後段の切り方」の段⑤でつなぐ。 */
function unwiredAction(): void {}
