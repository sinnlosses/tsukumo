// セッション1つの行（顔と、名前と状態・フェーズ・吹き出しの段）と、行の右上の ⋯、会話の画面がまだ無い行（起動中・起動に失敗）。
// 値と呼び先だけを受け、store を読まない。何を出すかは受けた値で決まり、状態ごとの条件を持たない。
// 差し色は行の器の `--room-accent` に流し、吹き出しと「続き」の地が読む。
// 押せる面は行いっぱいに敷き、中身はその上に重ねる（中身にボタンを置いても入れ子にならない）。

import clsx from "clsx"
import { type ReactElement, type Ref, useId, useState } from "react"

import { ROOM_STATUS_MARKS } from "../../../../../domain/room-status-mark.ts"
import { useResizeObservedRef } from "../../../../../hooks/use-observed-ref.ts"
import { Menu, type MenuSection } from "../../../../ui/menu/menu.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Spinner } from "../../../../ui/spinner/spinner.tsx"
import { VisuallyHidden } from "../../../../ui/visually-hidden/visually-hidden.tsx"
import type { RowEmphasis, RowStatusFace } from "../../domain/row-standing.ts"
import { SessionFace, type SessionFaceProps } from "../session-face/session-face.tsx"
import toneStyles from "./room-tone.module.css"
import styles from "./session-row.module.css"

export type SessionRowProps = {
  readonly face: SessionFaceProps
  readonly name: string
  /** 部屋の名前の字の強弱。 */
  readonly emphasis: RowEmphasis
  /** 空なら出さない。 */
  readonly place: string
  /** 空なら出さない。 */
  readonly worktreeState: string
  readonly status: RowStatusFace
  /** 空でも、⋯ を重ねる場所だけは残す。 */
  readonly time: string
  /** 位置は空なら出さない。 */
  readonly phase?: { readonly position: string; readonly name: string }
  readonly opened: boolean
  readonly accent?: string
  /** 出さないあいだは無い。 */
  readonly speech?: string
  readonly speechExpanded: boolean
  readonly onSpeechExpanded: (speech: string, expanded: boolean) => void
  /** 吹き出しのセリフの下に置く、答え待ちの問い。渡すと吹き出しに答え待ちの色の枠を付ける。 */
  readonly bubbleContent?: ReactElement
  /** 吹き出しの代わりに置く、止まった理由。 */
  readonly reason?: ReactElement
  readonly onOpen: () => void
  /** 行いっぱいに敷いた押せる面。 */
  readonly surfaceRef?: Ref<HTMLButtonElement>
  readonly menu: readonly MenuSection[]
  /** 操作を送っているあいだ、⋯ を押せなくする。 */
  readonly busy: boolean
  /** 行の操作が断られた・届かなかったことの知らせ。 */
  readonly notice?: string
}

export function SessionRow(props: SessionRowProps): ReactElement {
  const { phase, speech, bubbleContent } = props
  const faceId = useId()
  const headId = useId()
  const phaseId = useId()
  const speechId = useId()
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
      className={clsx(toneStyles["room-tone"], styles["session-row"])}
      data-status={props.face.status}
      data-menu-host={props.menu.length > 0}
      {...(props.accent === undefined ? {} : { style: { "--room-accent": props.accent } })}
    >
      <RowButton
        hover="container"
        className={styles["row-surface"]}
        buttonRef={props.surfaceRef}
        pressed={props.opened}
        ariaLabelledBy={[faceId, headId, phaseId, speechId].join(" ")}
        onClick={props.onOpen}
      />
      <div className={styles["row-body"]}>
        <span id={faceId}>
          <SessionFace {...props.face} />
        </span>
        <div className={styles["row-main"]}>
          <span className={styles["row-lead"]}>
            <span id={headId} className={styles["row-head"]}>
              <span className={styles["head-text"]}>
                <span className={styles["room-name"]} data-emphasis={props.emphasis}>
                  {props.name}
                </span>
                {props.place !== "" && <span className={styles["room-place"]}>{props.place}</span>}
                {props.worktreeState !== "" && (
                  <span className={styles["worktree-state"]}>{props.worktreeState}</span>
                )}
              </span>
              <RowStatus {...props.status} />
              <span className={styles.time}>{props.time}</span>
            </span>
            {phase !== undefined && (
              <span id={phaseId} className={styles["row-phase"]}>
                {phase.position !== "" && <span className={styles.position}>{phase.position}</span>}
                <span className={styles.phase}>{phase.name}</span>
              </span>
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
          {props.reason}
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
 * 会話の画面がまだ無い行（起動中・起動に失敗）。押しても開かない。
 * 顔の場所に起動中の輪か失敗の図柄を置き、1段目に作業ツリー名と状態の語、その下に段の字か理由を出す。
 */
export function SlotRow(props: {
  readonly status: "starting" | "failed"
  readonly name: string
  readonly label: string
  readonly note: string
  readonly cwd: string
  readonly menu: readonly MenuSection[]
}): ReactElement {
  return (
    <div
      className={clsx(toneStyles["room-tone"], styles["slot-row"])}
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
          <RowStatus mark={{ kind: "none" }} label={props.label} word="shown" />
          <span className={styles.time} />
        </span>
        <span className={styles["slot-note"]}>{props.note}</span>
      </span>
      <RowMenu label={`${props.name}の操作`} sections={props.menu} busy={false} />
    </div>
  )
}

/** 状態の図柄は色で、語は地の字で出す。 */
function RowStatus(props: RowStatusFace): ReactElement {
  const { mark } = props
  return (
    <span className={styles["row-status"]}>
      {mark.kind === "glyph" && (
        <span className={styles["status-mark"]} aria-hidden="true">
          {mark.text}
        </span>
      )}
      {mark.kind === "spinner" && <span className={styles["status-spinner"]} aria-hidden="true" />}
      {props.word === "shown" ? (
        props.label
      ) : (
        <VisuallyHidden element="span">{props.label}</VisuallyHidden>
      )}
    </span>
  )
}
