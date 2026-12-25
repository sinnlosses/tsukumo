// サイドバーの部屋の行（顔と3段）と、部屋の画面がまだ無い行（起動中・起動に失敗）。
// 行の器の `data-status` が状態の色 `--room-tone` を決め、顔の枠と状態の図柄が同じ色を読む。
// 部屋が様子で渡した差し色は行の器の `--room-accent` に流し、吹き出しと「続き」の地が読む。

import { type ReactElement, useId, useState } from "react"

import { ROOM_STATUS_MARKS } from "../../../../../domain/room-status-mark.ts"
import { useResizeObservedRef } from "../../../../../hooks/use-observed-ref.ts"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Menu, type MenuSection } from "../../../../ui/menu/menu.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Spinner } from "../../../../ui/spinner/spinner.tsx"
import type { HubRoom } from "../../domain/hub-snapshot.ts"
import { roomRowViewOf } from "../../domain/room-row-view.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import styles from "./room-row.module.css"

/** 押すと一覧でこの部屋を開く。⋯ は押せる本体の外に重ね、乗せたとき・フォーカスしたとき・開いているあいだだけ出す。 */
export function RoomRow(props: {
  readonly room: HubRoom
  readonly page: HubPageModel
  readonly worktreeState: string
  readonly menu: readonly MenuSection[]
  /** 操作を送っているあいだ、⋯ を押せなくする。 */
  readonly busy: boolean
}): ReactElement {
  const { room, page } = props
  const view = roomRowViewOf({
    room,
    view: page.view,
    entry: page.statuses.get(room.port),
    digest: page.digests.get(room.port),
  })
  const { status, progress } = view
  const speechId = useId()
  const [overflowing, setOverflowing] = useState(false)
  const speech = view.speech
  const expanded = speech !== undefined && page.openedSpeeches.get(room.port) === speech
  // セリフが替わっても測り直せるよう、測る関数を speech にも依らせる（依らないと ref が付け直されない）。
  const speechRef = useResizeObservedRef<HTMLSpanElement>(
    (element) => {
      if (!expanded && speech !== undefined) {
        setOverflowing(element.scrollHeight > element.clientHeight)
      }
    },
    () => undefined,
  )
  return (
    <div
      className={styles["room-row"]}
      data-status={status}
      data-menu-host={props.menu.length > 0}
      {...(view.accent === undefined ? {} : { style: { "--room-accent": view.accent } })}
    >
      <RowButton
        hover="container"
        className={styles["row-body"]}
        pressed={view.opened}
        onClick={() => {
          page.onInput({ kind: "row", port: room.port })
        }}
      >
        <span className={styles.face}>
          <CharacterFace url={view.face.url} alt={view.face.alt} className={styles["face-image"]} />
        </span>
        <span className={styles["row-main"]}>
          <span className={styles["row-head"]}>
            <span className={styles["head-text"]}>
              <span className={styles["room-title"]}>
                <span className={styles["number-slot"]}>
                  <span
                    className={styles["room-number"]}
                    data-owner={room.owner.kind}
                    data-key-ready={page.keyReady.has(room.port)}
                  >
                    {room.number}
                  </span>
                </span>
                <span className={styles["room-name"]}>{room.name}</span>
              </span>
              {room.place !== "" && <span className={styles["room-place"]}>{room.place}</span>}
              {props.worktreeState !== "" && (
                <span className={styles["worktree-state"]}>{props.worktreeState}</span>
              )}
            </span>
            {status !== "hidden" && (
              <RowStatus
                mark={ROOM_STATUS_MARKS[status].mark}
                label={ROOM_STATUS_MARKS[status].label}
              />
            )}
          </span>
          {speech !== undefined && (
            <span className={styles.speech} data-expanded={expanded}>
              <span id={speechId} ref={speechRef} className={styles["speech-text"]}>
                {speech}
              </span>
            </span>
          )}
          {progress.kind === "shown" && (
            <span className={styles["row-progress"]}>
              <span className={styles["progress-lead"]}>
                <span className={styles.segments}>
                  {progress.segments.map((segment, index) => (
                    <span
                      key={`${String(index)}-${segment}`}
                      className={styles.segment}
                      data-segment={segment}
                    />
                  ))}
                </span>
                {progress.position !== "" && (
                  <span className={styles.position}>{progress.position}</span>
                )}
                <span className={styles.phase}>{progress.phase}</span>
              </span>
              <span className={styles.time}>{progress.time}</span>
            </span>
          )}
        </span>
      </RowButton>
      {speech !== undefined && (overflowing || expanded) && (
        <button
          type="button"
          className={styles["speech-toggle"]}
          aria-expanded={expanded}
          aria-controls={speechId}
          onClick={() => {
            page.onInput({
              kind: "speech-expanded",
              port: room.port,
              speech,
              expanded: !expanded,
            })
          }}
        >
          {expanded ? "たたむ" : "続き"}
          <span className={styles["toggle-mark"]} aria-hidden="true" />
        </button>
      )}
      <RowMenu label={`${room.name}の操作`} sections={props.menu} busy={props.busy} />
    </div>
  )
}

/** 行の右上に重ねる ⋯。組が無ければ出さない。器が `data-menu-host` を持つと、乗せたとき・フォーカスしたとき・開いているあいだだけ出る。 */
export function RowMenu(props: {
  readonly label: string
  readonly sections: readonly MenuSection[]
  readonly busy: boolean
}): ReactElement {
  return props.sections.length === 0 ? (
    <></>
  ) : (
    <span className={styles["row-menu"]}>
      <Menu triggerLabel={props.label} disabled={props.busy} items={props.sections} className="" />
    </span>
  )
}

/**
 * 部屋の画面がまだ無い行（起動中・起動に失敗）。押しても開かない。
 * 顔の場所に起動中の輪か失敗の図柄を置き、1段目に作業ツリー名と状態の語、その下に段の字か理由を出す。
 */
export function SlotRow(
  props: {
    readonly name: string
    readonly label: string
    readonly note: string
    readonly cwd: string
    readonly menu: readonly MenuSection[]
    /** 操作を送っているあいだ、⋯ と「ログを開く」を押せなくする。 */
    readonly busy: boolean
  } & (
    | { readonly status: "starting" }
    | { readonly status: "failed"; readonly onOpenLog: () => void }
  ),
): ReactElement {
  return (
    <div
      className={styles["slot-row"]}
      data-status={props.status}
      data-menu-host={props.menu.length > 0}
      title={props.cwd}
    >
      <span className={styles["slot-mark"]}>
        {props.status === "starting" ? (
          <Spinner className={styles["slot-spinner"]} />
        ) : (
          <span className={styles["failed-mark"]} aria-hidden="true">
            {ROOM_STATUS_MARKS.failed.mark}
          </span>
        )}
      </span>
      <span className={styles["row-main"]}>
        <span className={styles["row-head"]}>
          <span className={styles["slot-name"]}>{props.name}</span>
          <RowStatus mark="" label={props.label} />
        </span>
        <span className={styles["slot-note"]}>
          <span className={styles["slot-note-text"]}>{props.note}</span>
          {props.status === "failed" && (
            <Button
              variant="ghost"
              size="label"
              pressed="none"
              disabled={props.busy}
              disclosure={{ kind: "none" }}
              ariaLabel={`${props.name}のログを開く`}
              className={styles["open-log"]}
              onClick={props.onOpenLog}
            >
              ログを開く
            </Button>
          )}
        </span>
      </span>
      <RowMenu label={`${props.name}の操作`} sections={props.menu} busy={props.busy} />
    </div>
  )
}

/** 状態の図柄は色で、語は地の字で出す。 */
function RowStatus(props: { readonly mark: string; readonly label: string }): ReactElement {
  return (
    <span className={styles["row-status"]}>
      {props.mark !== "" && (
        <span className={styles["status-mark"]} aria-hidden="true">
          {props.mark}
        </span>
      )}
      {props.label}
    </span>
  )
}
