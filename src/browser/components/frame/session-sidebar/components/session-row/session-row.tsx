// セッション1つの行（顔と3段）と、行の右上の ⋯、部屋の画面がまだ無い行（起動中・起動に失敗）。本体のサイドバーとハブのサイドバーの両方が描く。
// 値と呼び先だけを受け、store を読まない。
// 行の器の `data-status` が状態の色 `--room-tone` を決め、顔の枠と状態の図柄が同じ色を読む。
// 差し色は行の器の `--room-accent` に流し、吹き出しと「続き」の地が読む。
// 押せる面は行いっぱいに敷き、中身はその上に重ねる（中身にボタンを置いても入れ子にならない）。

import { type ReactElement, type Ref, useId, useState } from "react"

import type { RoomStatus } from "../../../../../../shared/session/conversation-moment.ts"
import type { WorkSegmentState } from "../../../../../../shared/session/work-segment.ts"
import { ROOM_STATUS_MARKS } from "../../../../../domain/room-status-mark.ts"
import { useResizeObservedRef } from "../../../../../hooks/use-observed-ref.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { Menu, type MenuSection } from "../../../../ui/menu/menu.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Spinner } from "../../../../ui/spinner/spinner.tsx"
import { CharacterFace } from "../../../character-face.tsx"
import styles from "./session-row.module.css"

/** 行に出す状態の語。`hidden` は語を出さず、顔の枠を行の地に戻す。 */
export type SessionRowStatus = Exclude<RoomStatus, "none"> | "hidden"

export type SessionRowProgress =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly segments: readonly WorkSegmentState[]
      readonly position: string
      readonly phase: string
      readonly time: string
    }

export type SessionRowProps = {
  readonly number: number
  /** 番号の札へそのまま載せる印。 */
  readonly numberAttributes?: Readonly<Record<`data-${string}`, string>>
  readonly name: string
  /** 空なら出さない。 */
  readonly place: string
  /** 空なら出さない。 */
  readonly worktreeState: string
  readonly status: SessionRowStatus
  readonly opened: boolean
  /** 顔の無いパックは `url` を持たない。`alt` は話し手。 */
  readonly face: { readonly url?: string; readonly alt?: string }
  readonly accent?: string
  /** 出さないあいだは無い。 */
  readonly speech?: string
  readonly speechExpanded: boolean
  readonly onSpeechExpanded: (speech: string, expanded: boolean) => void
  /** 吹き出しのセリフの下に置く中身。答え待ちの行では吹き出しの枠を答え待ちの色にする。 */
  readonly bubbleContent?: ReactElement
  readonly progress: SessionRowProgress
  readonly onOpen: () => void
  /** 行いっぱいに敷いた押せる面。 */
  readonly surfaceRef?: Ref<HTMLButtonElement>
  readonly menu: readonly MenuSection[]
  /** 操作を送っているあいだ、⋯ を押せなくする。 */
  readonly busy: boolean
  /** 行の操作が断られた・届かなかったことの知らせ。 */
  readonly notice?: string
}

/** ⋯ は押せる面の外に重ね、乗せたとき・フォーカスしたとき・開いているあいだだけ出す。 */
export function SessionRow(props: SessionRowProps): ReactElement {
  const { status, progress, speech, bubbleContent } = props
  const faceId = useId()
  const headId = useId()
  const speechId = useId()
  const progressId = useId()
  const [overflowing, setOverflowing] = useState(false)
  const expanded = speech !== undefined && props.speechExpanded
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
      className={styles["session-row"]}
      data-status={status}
      data-menu-host={props.menu.length > 0}
      {...(props.accent === undefined ? {} : { style: { "--room-accent": props.accent } })}
    >
      <RowButton
        hover="container"
        className={styles["row-surface"]}
        buttonRef={props.surfaceRef}
        pressed={props.opened}
        ariaLabelledBy={[faceId, headId, speechId, progressId].join(" ")}
        onClick={props.onOpen}
      />
      <div className={styles["row-body"]}>
        <span id={faceId} className={styles.face}>
          <CharacterFace
            url={props.face.url}
            alt={props.face.alt}
            className={styles["face-image"]}
          />
        </span>
        <div className={styles["row-main"]}>
          <span id={headId} className={styles["row-head"]}>
            <span className={styles["head-text"]}>
              <span className={styles["room-title"]}>
                <span className={styles["number-slot"]}>
                  <span className={styles["room-number"]} {...props.numberAttributes}>
                    {props.number}
                  </span>
                </span>
                <span className={styles["room-name"]}>{props.name}</span>
              </span>
              {props.place !== "" && <span className={styles["room-place"]}>{props.place}</span>}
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
          {(speech !== undefined || bubbleContent !== undefined) && (
            <div
              className={styles.speech}
              data-expanded={expanded}
              data-with-content={bubbleContent !== undefined}
            >
              {speech !== undefined && (
                <span id={speechId} ref={speechRef} className={styles["speech-text"]}>
                  {speech}
                </span>
              )}
              {bubbleContent}
            </div>
          )}
          {progress.kind === "shown" && (
            <span id={progressId} className={styles["row-progress"]}>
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
          {props.notice !== undefined && (
            <span role="alert" className={styles["row-notice"]}>
              {props.notice}
            </span>
          )}
        </div>
      </div>
      {speech !== undefined && (overflowing || expanded) && (
        <button
          type="button"
          className={styles["speech-toggle"]}
          aria-expanded={expanded}
          aria-controls={speechId}
          onClick={() => {
            props.onSpeechExpanded(speech, !expanded)
          }}
        >
          {expanded ? "たたむ" : "続き"}
          <span className={styles["toggle-mark"]} aria-hidden="true" />
        </button>
      )}
      <RowMenu label={`${props.name}の操作`} sections={props.menu} busy={props.busy} />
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
    /** `onOpenLog` が無ければ「ログを開く」を出さない。 */
    | { readonly status: "failed"; readonly onOpenLog?: () => void }
  ),
): ReactElement {
  const onOpenLog = props.status === "failed" ? props.onOpenLog : undefined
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
          {onOpenLog !== undefined && (
            <Button
              variant="ghost"
              size="label"
              pressed="none"
              disabled={props.busy}
              disclosure={{ kind: "none" }}
              ariaLabel={`${props.name}のログを開く`}
              className={styles["open-log"]}
              onClick={onOpenLog}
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
