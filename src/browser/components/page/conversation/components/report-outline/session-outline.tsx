// 左の札のセッション側の中身。
// 「ピン留め」「今日」「昨日」の群に行を並べ、末尾に切り替え画面を開く口を置く。
// 使用中の行は白抜きの丸を添えて押せない。行を押すと札の右隣に詳細が開き、同じ行をもう一度押すと閉じる。
// 切り替えるのは詳細のボタンとピンの行の ↩ だけで、行を押す・Enter を押すだけでは切り替えない。

import type { KeyboardEvent, ReactElement, RefObject } from "react"

import { SESSION_PIN_REFUSAL_REASON } from "../../../../../../shared/frame-error-reason.ts"
import type { SessionPinRefusal } from "../../../../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../../../../shared/session/session-id.ts"
import { focusPressedOpener } from "../../../../../utils/focus-return.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { PinIcon, ReturnIcon } from "../../../../ui/icon/icon.tsx"
import { Kbd } from "../../../../ui/kbd/kbd.tsx"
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
    if (detail !== undefined) {
      onMove(step)
      return
    }
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(SESSION_ROW_SELECTOR)]
    const focused = rows.findIndex((element) => element === document.activeElement)
    rows[focused + step]?.focus()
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
        <button
          type="button"
          className={styles["outline-session-more"]}
          onClick={(event) => {
            focusPressedOpener(event.currentTarget)
            onOpenSwitcher()
          }}
        >
          <span className={styles["outline-row-text"]}>{OPEN_SWITCHER_LABEL}</span>
          <Kbd keys="mod+j" />
        </button>
      </div>
      <SessionDetailPanel detail={detail} pop={pop} />
    </>
  )
}

/** ↑ は前へ、↓ は次へ。ほかのキーは 0。 */
function stepOf(key: string): number {
  if (key === "ArrowDown") {
    return 1
  }
  return key === "ArrowUp" ? -1 : 0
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
      <button
        type="button"
        ref={props.selected ? props.anchorRef : undefined}
        className={styles["outline-session"]}
        data-session-row=""
        aria-disabled={blocked}
        aria-current={row.current ? "true" : undefined}
        aria-expanded={props.selected}
        title={rowTitle(row)}
        onClick={() => {
          if (!blocked) {
            props.onSelectRow(row.key)
          }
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
      </button>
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
