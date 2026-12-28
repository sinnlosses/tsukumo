// サイドバーを開く・畳むボタン。押すと、サイドバーの頭のボタンと、ドックの列のボタン（引き出しの配置では画面のナビの帯のボタン）が入れ替わる。
// 打っている途中の入力欄を離れないよう、ポインタで押してもフォーカスを取らない。キーで押したときは、入れ替わりに出るボタンへフォーカスを渡す。

import { type ReactElement, useRef } from "react"

import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { Button } from "../../../ui/button/button.tsx"
import { SidebarIcon } from "../../../ui/icon/icon.tsx"
import styles from "./sidebar-toggle.module.css"

const AWAITING = ROOM_STATUS_MARKS["awaiting-answer"]

export function SidebarToggle(props: {
  readonly label: string
  /** ボタンに添える答え待ちの件数。0 なら出さない。 */
  readonly awaiting: number
  /** 引き出しを開くボタンだけが渡す。 */
  readonly drawerOpen?: boolean
}): ReactElement {
  const { label, awaiting, drawerOpen } = props
  const toggle = useSessionSidebar((state) => state.toggle)
  const focusesToggle = useSessionSidebar((state) => state.focusesToggle)
  const holderRef = useRef<HTMLSpanElement>(null)
  const count = `${AWAITING.label} ${String(awaiting)}`
  return (
    <span
      ref={holderRef}
      className={styles["toggle-holder"]}
      data-awaiting={awaiting > 0}
      onMouseDown={(event) => {
        event.preventDefault()
      }}
    >
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={false}
        disclosure={
          drawerOpen === undefined ? { kind: "none" } : { kind: "dialog", expanded: drawerOpen }
        }
        ariaLabel={awaiting > 0 ? `${label}（${count}）` : label}
        title={`${label}（⌥⌥）`}
        hasMountFocus={focusesToggle}
        className={styles["sidebar-toggle"]}
        onClick={() => {
          toggle({ focusesToggle: holderRef.current?.contains(document.activeElement) ?? false })
        }}
      >
        <SidebarIcon />
        {awaiting > 0 && (
          <span className={styles["awaiting-text"]}>
            <span className={styles["awaiting-mark"]} aria-hidden="true">
              {AWAITING.mark}
            </span>{" "}
            {count}
          </span>
        )}
      </Button>
    </span>
  )
}
