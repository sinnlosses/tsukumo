// サイドバーの頭の1行。印・答え待ちのボタン・格子｜一覧・「＋」（部屋を追加）・「↻」（読み直し）を並べる。

import type { ReactElement } from "react"

import { ROOM_STATUS_MARKS } from "../../../../../domain/room-status-mark.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { PlusIcon, RefreshIcon } from "../../../../ui/icon/icon.tsx"
import { SegmentedControl } from "../../../../ui/segmented-control/segmented-control.tsx"
import { SmallIconButton } from "../../../../ui/small-icon-button/small-icon-button.tsx"
import { StatusDot } from "../../../../ui/status-dot/status-dot.tsx"
import { HUB_PAGE_TITLE } from "../../domain/hub-page.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import styles from "./hub-sidebar.module.css"

export type HubSidebarHeadProps = {
  readonly roomCount: number
  readonly page: HubPageModel
  readonly onReload: () => void
}

type SwitchView = "grid" | "list"

const AWAITING = ROOM_STATUS_MARKS["awaiting-answer"]

const SWITCH_ITEMS = [
  { value: "grid", label: "格子" },
  { value: "list", label: "一覧" },
] as const satisfies readonly { readonly value: SwitchView; readonly label: string }[]

/** 部屋が0件のときは格子｜一覧を出さない。答え待ちの部屋が無いときは答え待ちのボタンを出さない。 */
export function HubSidebarHead(props: HubSidebarHeadProps): ReactElement {
  const { page } = props
  return (
    <div className={styles["sidebar-head"]}>
      <span
        className={styles["sidebar-mark"]}
        role="img"
        aria-label={HUB_PAGE_TITLE}
        title={HUB_PAGE_TITLE}
      >
        ◫
      </span>
      <div className={styles["head-actions"]}>
        {page.awaiting > 0 && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            title={`${AWAITING.label}の部屋へ移る（⌃⌥A）`}
            className={styles["jump-awaiting"]}
            onClick={() => {
              page.onInput({ kind: "jump-awaiting" })
            }}
          >
            <StatusDot tone="warn" label={AWAITING.label} />
            <span className={styles["jump-label"]}>{AWAITING.label}</span>{" "}
            <span>{page.awaiting}</span>
          </Button>
        )}
        {props.roomCount > 0 && (
          <span className={styles["view-switch"]} title="⌥ を2度押しで切り替え・⌃⌥0 で格子">
            <SegmentedControl
              label="表示"
              size="sm"
              fit="content"
              value={switchViewOf(page.view)}
              items={SWITCH_ITEMS}
              onChange={(next) => {
                page.onInput({ kind: next === "grid" ? "switch-grid" : "switch-list" })
              }}
            />
          </span>
        )}
        <SmallIconButton
          label="部屋を追加"
          tooltip="部屋を追加"
          onClick={() => {
            page.onInput({
              kind: "dialog",
              dialog: { kind: "add-room", start: { kind: "default" } },
            })
          }}
        >
          <PlusIcon />
        </SmallIconButton>
        <SmallIconButton label="再読み込み" tooltip="再読み込み" onClick={props.onReload}>
          <RefreshIcon />
        </SmallIconButton>
      </div>
    </div>
  )
}

function switchViewOf(view: HubPageModel["view"]): SwitchView {
  return view === "no-room" || view.view === "grid" ? "grid" : "list"
}
