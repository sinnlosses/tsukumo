// 左の札のセッション側の中身。
// 「ピン留め」「今日」「昨日」の群に行を並べ、末尾に切り替え画面を開く口を置く。
// 使用中の行は白抜きの丸を添えて押せない。行を押すと札の右隣に詳細が開き、同じ行をもう一度押すと閉じる。
// 切り替えるのは詳細のボタンとピンの行の ↩ だけで、行を押す・Enter を押すだけでは切り替えない。

import type { KeyboardEvent, ReactElement, RefObject } from "react"

import { SESSION_PIN_REFUSAL_REASON } from "../../../../../../shared/frame-error-reason.ts"
import type { SessionPinRefusal } from "../../../../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../../../../shared/session/session-id.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { PinIcon, ReturnIcon } from "../../../../ui/icon/icon.tsx"
import { Kbd } from "../../../../ui/kbd/kbd.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import {
  SESSION_OUTLINE_GROUP_LABELS,
  type SessionOutlineRow,
} from "./domain/session-outline-row.ts"
import type { SessionDetailPop } from "./hooks/use-session-detail-pop.ts"
import type { SessionOutlineModel, SessionRowActions } from "./hooks/use-session-outline.ts"
import styles from "./report-outline.module.css"
import { SessionDetailPanel } from "./session-detail-panel.tsx"

const OCCUPIED_TITLE = "別のウィンドウで使用中"
const OPEN_SWITCHER_LABEL = "ほかの作業ツリー・探す"
const PIN_LABEL = "ピン留めする"
const SESSION_ROW_SELECTOR = "button[data-session-row]:not([aria-disabled='true'])"

export function SessionOutline({
  sections,
  rowActions,
  selectedKey,
  onSelectRow,
  detail,
  onMove,
  pop,
  onOpenSwitcher,
}: SessionOutlineModel): ReactElement {
  const { anchorRef, listRef } = pop
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape" && detail !== undefined) {
      event.preventDefault()
      detail.onClose()
      anchorRef.current?.focus()
      return
    }
    const step = stepOf(event.key)
    if (step === 0) {
      return
    }
    event.preventDefault()
    // 外側の `nav` も ↑↓ で全部のボタンを送るので、ここで止める。
    event.stopPropagation()
    if (detail !== undefined) {
      onMove(step)
      return
    }
    focusNextRow(event.currentTarget, step)
  }
  return (
    <>
      <div ref={listRef} className={styles["outline-session-list"]} onKeyDown={onKeyDown}>
        {sections.map((section) => (
          <div
            key={section.group}
            role="group"
            aria-label={SESSION_OUTLINE_GROUP_LABELS[section.group]}
            className={styles["outline-session-group"]}
          >
            <div className={styles["outline-session-group-head"]} aria-hidden="true">
              {section.group === "pinned" && (
                <span className={styles["outline-session-group-icon"]}>
                  <PinIcon />
                </span>
              )}
              {SESSION_OUTLINE_GROUP_LABELS[section.group]}
            </div>
            {section.rows.map((row) => (
              <SessionRow
                key={row.key}
                row={row}
                selected={row.key === selectedKey}
                anchorRef={anchorRef}
                pop={pop}
                onSelectRow={onSelectRow}
                actions={rowActions}
              />
            ))}
          </div>
        ))}
        <RowButton
          className={styles["outline-session-more"]}
          hover="self"
          disclosure={{ kind: "opener" }}
          onClick={onOpenSwitcher}
        >
          <span className={styles["outline-row-text"]}>{OPEN_SWITCHER_LABEL}</span>
          <Kbd keys="mod+j" />
        </RowButton>
      </div>
      <SessionDetailPanel detail={detail} pop={pop} />
    </>
  )
}

/** ↑ は前へ、↓ は次へ。ほかのキーは 0。 */
function stepOf(key: string): -1 | 0 | 1 {
  if (key === "ArrowDown") {
    return 1
  }
  return key === "ArrowUp" ? -1 : 0
}

/**
 * フォーカスのある行（右端の口にあるときも、その行）から `step` の向きで、使用中でない行の本体へ移る。
 * どの行にも無いとき（末尾の口）は、並びの後ろから数える。
 */
function focusNextRow(list: HTMLElement, step: -1 | 1): void {
  const rows = [...list.querySelectorAll<HTMLElement>("button[data-session-row]")]
  const focused = rows.findIndex((row) => row.parentElement?.contains(document.activeElement))
  const from = focused === -1 ? rows.length : focused
  const next =
    step === 1 ? rows.slice(from + 1).find(isReachable) : rows.slice(0, from).findLast(isReachable)
  next?.focus()
}

function isReachable(row: HTMLElement): boolean {
  return row.matches(SESSION_ROW_SELECTOR)
}

type SessionRowEnd =
  | { readonly kind: "return"; readonly sessionId: SessionId }
  | { readonly kind: "pin"; readonly sessionId: SessionId }
  | { readonly kind: "time" }

/** 本体のボタンと右端の口は兄弟に並べる（ボタンを入れ子にしない）。 */
function SessionRow(props: {
  readonly row: SessionOutlineRow
  readonly selected: boolean
  /** 開いている行だけが結ぶ。詳細の面はこの行に結ぶ。 */
  readonly anchorRef: RefObject<HTMLButtonElement | null>
  readonly pop: SessionDetailPop
  readonly onSelectRow: (key: string) => void
  readonly actions: SessionRowActions
}): ReactElement {
  const { row, actions } = props
  const blocked = row.sessionId === undefined || row.occupiedElsewhere
  const end = rowEnd(row)
  return (
    <div
      className={styles["outline-session-item"]}
      data-selected={props.selected}
      data-current={row.current}
      data-pinned={row.pin !== undefined}
    >
      <RowButton
        buttonRef={props.selected ? props.anchorRef : undefined}
        className={styles["outline-session"]}
        hover="container"
        attributes={{ "data-session-row": "" }}
        disabled={blocked}
        current={row.current ? true : undefined}
        disclosure={{ kind: "expander", expanded: props.selected }}
        title={rowTitle(row)}
        onClick={() => {
          props.onSelectRow(row.key)
        }}
        onKeyDown={(event) => {
          // 面は最上層に出るので、順に Tab を送ると詳細へ届くまで後ろの行を通る。開いている行からは直に詳細のボタンへ移す。
          if (event.key === "Tab" && !event.shiftKey && props.selected) {
            event.preventDefault()
            props.pop.focusDetail()
          }
        }}
      >
        <span
          className={styles["outline-session-mark"]}
          data-occupied={row.occupiedElsewhere}
          aria-hidden="true"
        />
        <span className={styles["outline-row-text"]}>{row.heading}</span>
        {row.pin?.label !== undefined && (
          <span className={styles["outline-session-expiry"]}>{row.pin.label}</span>
        )}
        {end.kind !== "return" && (
          <span className={styles["outline-session-time"]}>{row.timeLabel}</span>
        )}
      </RowButton>
      {end.kind === "return" && (
        <ReturnButton
          sessionId={end.sessionId}
          heading={row.heading}
          blockedTitle={row.occupiedElsewhere ? OCCUPIED_TITLE : actions.blockedTitle}
          onReturn={actions.returnTo}
        />
      )}
      {end.kind === "pin" && (
        <span className={styles["outline-session-pin-slot"]}>
          <PinButton
            availability={actions.pinAvailability(end.sessionId)}
            onPin={() => {
              actions.pin(end.sessionId, true)
            }}
          />
        </span>
      )}
    </div>
  )
}

function rowEnd(row: SessionOutlineRow): SessionRowEnd {
  if (row.sessionId === undefined) {
    return { kind: "time" }
  }
  if (row.pin === undefined) {
    return { kind: "pin", sessionId: row.sessionId }
  }
  return row.current ? { kind: "time" } : { kind: "return", sessionId: row.sessionId }
}

function rowTitle(row: SessionOutlineRow): string {
  if (row.occupiedElsewhere) {
    return OCCUPIED_TITLE
  }
  return row.pin === undefined ? row.heading : `${row.heading}\n${row.pin.title}`
}

function ReturnButton(props: {
  readonly sessionId: SessionId
  readonly heading: string
  readonly blockedTitle?: string
  readonly onReturn: (sessionId: SessionId) => void
}): ReactElement {
  const label = `${props.heading}に戻る`
  return (
    <button
      type="button"
      className={styles["outline-session-action"]}
      data-action="return"
      aria-label={label}
      title={props.blockedTitle ?? label}
      aria-disabled={props.blockedTitle !== undefined}
      onClick={() => {
        if (props.blockedTitle === undefined) {
          props.onReturn(props.sessionId)
        }
      }}
    >
      <ReturnIcon />
    </button>
  )
}

function PinButton(props: {
  readonly availability: "pinnable" | SessionPinRefusal
  readonly onPin: () => void
}): ReactElement {
  const { availability } = props
  return (
    <Button
      variant="outline"
      size="label"
      pressed="none"
      disclosure={{ kind: "none" }}
      ariaLabel={PIN_LABEL}
      disabled={availability !== "pinnable"}
      title={availability === "pinnable" ? PIN_LABEL : SESSION_PIN_REFUSAL_REASON[availability]}
      className={styles["outline-session-action"]}
      onClick={props.onPin}
    >
      <PinIcon />
    </Button>
  )
}
