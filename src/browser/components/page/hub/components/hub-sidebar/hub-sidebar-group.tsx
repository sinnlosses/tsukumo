// サイドバーのリポジトリの群1つ。見出しと、部屋・起動中・失敗・部屋の無い作業ツリー・レーンの行を並べる。
// 部屋の行は番号の札・名前・状態の語だけを出す。

import type { ReactElement } from "react"

import { ROOM_STATUS_MARKS } from "../../../../../domain/room-status-mark.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { PlusIcon } from "../../../../ui/icon/icon.tsx"
import { SmallIconButton } from "../../../../ui/small-icon-button/small-icon-button.tsx"
import { shownRoomStatus } from "../../domain/hub-page.ts"
import type { HubRoom, HubSnapshot } from "../../domain/hub-snapshot.ts"
import { type HubWorktreeStates, worktreeStateText } from "../../domain/hub-worktree-state.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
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

const EXTERNAL_ROOM_TITLE = "ハブが起こしていない部屋。止める操作は出さない"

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
      return room === undefined ? <></> : <RoomRow room={room} page={props.page} />
    }
    case "starting":
      return (
        <SlotRow
          name={row.name}
          status="starting"
          label={STARTING_LABEL}
          title={`${row.note}（${row.cwd}）`}
        />
      )
    case "failed":
      return (
        <SlotRow
          name={row.name}
          status="failed"
          label={row.label}
          title={`${row.note}（${row.cwd}）`}
        />
      )
    case "roomless":
      return <RoomlessRow row={row} worktreeStates={props.worktreeStates} />
    case "lane":
      return <LaneRow row={row} />
  }
}

/** 押すと一覧でこの部屋を開く。一覧と全面でこの部屋を開いているあいだ押された状態になる。中継の整う前は番号の札の枠を破線にする。 */
function RoomRow(props: { readonly room: HubRoom; readonly page: HubPageModel }): ReactElement {
  const { room, page } = props
  const status = shownRoomStatus(page.statuses.get(room.port))
  const opened =
    page.view !== "no-room" && page.view.view !== "grid" && page.view.room === room.port
  return (
    <button
      type="button"
      className={styles["room-row"]}
      aria-pressed={opened}
      title={roomRowTitle(room)}
      onClick={() => {
        page.onInput({ kind: "row", port: room.port })
      }}
    >
      <span
        className={styles["room-number"]}
        data-owner={room.owner.kind}
        data-key-ready={page.keyReady.has(room.port)}
        {...(room.owner.kind === "external" ? { title: EXTERNAL_ROOM_TITLE } : {})}
      >
        {room.number}
      </span>
      <span className={styles["row-name"]}>{room.name}</span>
      {status !== "hidden" && (
        <RowStatus
          status={status}
          mark={ROOM_STATUS_MARKS[status].mark}
          label={ROOM_STATUS_MARKS[status].label}
        />
      )}
    </button>
  )
}

/** 部屋の画面がまだ無い行（起動中・起動に失敗）。押しても開かない。段の字と理由は title で読む。 */
function SlotRow(props: {
  readonly name: string
  readonly status: "starting" | "failed"
  readonly label: string
  readonly title: string
}): ReactElement {
  return (
    <div className={styles["slot-row"]} title={props.title}>
      <span className={styles["row-name"]}>{props.name}</span>
      <RowStatus
        status={props.status}
        mark={props.status === "failed" ? ROOM_STATUS_MARKS.failed.mark : ""}
        label={props.label}
      />
    </div>
  )
}

/** 状態の図柄は色で、語は地の字で出す。 */
function RowStatus(props: {
  readonly status: string
  readonly mark: string
  readonly label: string
}): ReactElement {
  return (
    <span className={styles["row-status"]} data-status={props.status}>
      {props.mark !== "" && (
        <span className={styles["status-mark"]} aria-hidden="true">
          {props.mark}
        </span>
      )}
      {props.label}
    </span>
  )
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

function roomRowTitle(room: HubRoom): string {
  const keys =
    room.number <= 9 ? `格子で ${String(room.number)}・⌃⌥${String(room.number)}で開く` : "キーなし"
  return `${room.detail}（${keys}。番号の枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない）`
}

/** 押しても何も送らない。送り先は ADR 0163「後段の切り方」の段⑤でつなぐ。 */
function unwiredAction(): void {}
