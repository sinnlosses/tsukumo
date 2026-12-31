// サイドバーの頭。印と名前、対応が要る次のセッションへ移る種類ごとのボタン、プロジェクトを開くボタン、サイドバーを畳む（引き出しでは閉じる）ボタンを並べる。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { BRAND_MARK_URL } from "../../../../../shared/view-server/brand-mark.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { hasDrawer } from "../../../../domain/session-sidebar-placement.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { Button } from "../../../ui/button/button.tsx"
import { FolderPlusIcon } from "../../../ui/icon/icon.tsx"
import { type AttentionJump, attentionJumpsOf } from "../domain/attention.ts"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import toneStyles from "./session-row/room-tone.module.css"
import styles from "./sidebar-head.module.css"
import { SidebarToggle } from "./sidebar-toggle.tsx"

export function SidebarHead(props: {
  /** 画面の行の並びの順。 */
  readonly overviews: readonly SessionOverview[]
  readonly onSelect: SessionSelection
  /** 「プロジェクトを開く」のダイアログを開く。 */
  readonly onOpenProject: () => void
}): ReactElement {
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  const seenCompletions = useSessionOverview((state) => state.seenCompletions)
  const inDrawer = useSessionSidebar((state) => hasDrawer(state.placement))
  return (
    <div className={styles["sidebar-head"]}>
      <span className={styles["sidebar-name"]}>
        <img className={styles["sidebar-mark"]} src={BRAND_MARK_URL} alt="" />
        tsukumo
      </span>
      <span className={styles["head-actions"]}>
        {attentionJumpsOf(props.overviews, seenCompletions, shownSlot).map((jump) => (
          <AttentionButton key={jump.standing} jump={jump} onSelect={props.onSelect} />
        ))}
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

function AttentionButton(props: {
  readonly jump: AttentionJump
  readonly onSelect: SessionSelection
}): ReactElement {
  const { standing, count, target } = props.jump
  const { mark, label } = ROOM_STATUS_MARKS[standing]
  const keyHint = standing === "awaiting-answer" ? "（⌃⌥A）" : ""
  return (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      ariaLabel={`${label} ${String(count)}件。次へ移る`}
      title={`次の${label}のセッションへ移る${keyHint}`}
      className={styles["attention-jump"]}
      onClick={() => {
        props.onSelect(target)
      }}
    >
      <span
        className={clsx(toneStyles["room-tone"], styles["attention-mark"])}
        data-status={standing}
        aria-hidden="true"
      >
        {mark}
      </span>{" "}
      {count}
    </Button>
  )
}
