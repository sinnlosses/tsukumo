// サイドバーの頭。印と名前、次の答え待ちへ移るボタン、プロジェクトを開くボタン、サイドバーを畳む（引き出しでは閉じる）ボタンを並べる。

import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { awaitingCountOf, nextAwaitingSlot } from "../../../../domain/awaiting-session.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { hasDrawer } from "../../../../domain/session-sidebar-placement.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { Button } from "../../../ui/button/button.tsx"
import { FolderPlusIcon } from "../../../ui/icon/icon.tsx"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import styles from "./sidebar-head.module.css"
import { SidebarToggle } from "./sidebar-toggle.tsx"

const AWAITING = ROOM_STATUS_MARKS["awaiting-answer"]

/** 答え待ちの件が無いときは、移るボタンを出さない。 */
export function SidebarHead(props: {
  /** 画面の行の並びの順。 */
  readonly overviews: readonly SessionOverview[]
  readonly onSelect: SessionSelection
  /** 「プロジェクトを開く」のダイアログを開く。 */
  readonly onOpenProject: () => void
}): ReactElement {
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  const awaiting = awaitingCountOf(props.overviews)
  const next = nextAwaitingSlot(props.overviews, shownSlot)
  const inDrawer = useSessionSidebar((state) => hasDrawer(state.placement))
  return (
    <div className={styles["sidebar-head"]}>
      <span className={styles["sidebar-name"]}>
        <span className={styles["sidebar-mark"]} aria-hidden="true">
          t
        </span>
        tsukumo
      </span>
      <span className={styles["head-actions"]}>
        {next !== "none" && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            title={`次の${AWAITING.label}のセッションへ移る（⌃⌥A）`}
            className={styles["jump-awaiting"]}
            onClick={() => {
              props.onSelect({ slot: next, arrival: "inquiry" })
            }}
          >
            <span className={styles["awaiting-mark"]} aria-hidden="true">
              {AWAITING.mark}
            </span>{" "}
            {AWAITING.label} {awaiting}
          </Button>
        )}
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "opener" }}
          ariaLabel="プロジェクトを開く"
          title="プロジェクトを開く"
          className={styles["open-project"]}
          onClick={props.onOpenProject}
        >
          <FolderPlusIcon />
        </Button>
        <SidebarToggle
          label={inDrawer ? "セッションの一覧を閉じる" : "セッションの一覧を畳む"}
          awaiting={0}
        />
      </span>
    </div>
  )
}
