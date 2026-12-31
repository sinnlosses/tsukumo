// 切り替え画面の左の一覧。群の見出しと、2段の行と、続きを描くボタン。
//
// ピンのボタンを行の名前に混ぜず、行の子として読ませるため、`listbox` でなく `grid` で組む（`option` は子に操作を持てない）。
// フォーカスは探す欄に残り、選んだ `row` を `aria-activedescendant` が指す。

import { useId, type ReactElement } from "react"

import type {
  SessionBrowserAxis,
  SessionBrowserRow,
  SessionBrowserView,
} from "../../../../features/session-switcher/session-browser-group.ts"
import { sessionRowKey } from "../../../../features/session-switcher/session-row-selection.ts"
import {
  SessionPinCell,
  SessionRowFacts,
  SessionRowHeading,
} from "../../../../features/session-switcher/session-row.tsx"
import type { SessionListRow } from "../../../../features/session-switcher/session-switcher-row.ts"
import type { SessionRowActions } from "../../../../features/session-switcher/use-session-row-action.ts"
import { scrollIntoNearest } from "../../../../utils/scroll-into-nearest.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Text } from "../../../ui/text/text.tsx"
import type { ScreenNavSessionSwitcher } from "../hooks/use-session-switcher.ts"
import styles from "./session-browser-list.module.css"

const NO_MATCH = "当たるセッションが無い"
const NO_SESSIONS = "切り替えられるセッションはまだ無い"

type SessionBrowserListProps = {
  readonly listId: string
  readonly rowId: (row: SessionListRow) => string
  readonly switcher: ScreenNavSessionSwitcher
  readonly axis: SessionBrowserAxis
  readonly view: SessionBrowserView
  readonly selected?: SessionListRow
  readonly actions: SessionRowActions
  readonly onSelect: (row: SessionListRow) => void
  readonly onExtend: () => void
}

export function SessionBrowserList(props: SessionBrowserListProps): ReactElement {
  const { listId, switcher, view } = props
  return (
    <div className={styles["session-browser-list"]}>
      {view.matchCount === 0 && (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["session-browser-empty"]}
        >
          {switcher.rows.length === 0 ? NO_SESSIONS : NO_MATCH}
        </Text>
      )}
      <div
        id={listId}
        role="grid"
        aria-label="セッション"
        onMouseDown={(event) => {
          // 行かピンを押して探す欄からフォーカスが外れると、続けて押す ↑↓ と Enter が効かなくなる。
          event.preventDefault()
        }}
      >
        {view.groups.map((group) => (
          <div key={group.key} role="rowgroup" aria-label={group.label}>
            <div className={styles["session-browser-group-label"]} aria-hidden="true">
              {group.label}
              <span className={styles["session-browser-group-count"]}>{group.count}</span>
            </div>
            {group.rows.map((row) => (
              <BrowserRow key={sessionRowKey(row)} {...props} row={row} />
            ))}
          </div>
        ))}
      </div>
      {view.remainingCount > 0 && (
        <Button
          variant="ghost"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["session-browser-more"]}
          onClick={props.onExtend}
        >
          {`続きを表示する（残り ${String(view.remainingCount)} 件）`}
        </Button>
      )}
    </div>
  )
}

function BrowserRow({
  row,
  rowId,
  switcher,
  axis,
  selected,
  actions,
  onSelect,
}: SessionBrowserListProps & { readonly row: SessionBrowserRow }): ReactElement {
  const bodyId = useId()
  const picked = selected !== undefined && sessionRowKey(selected) === sessionRowKey(row)
  const session = row.kind === "session" ? row : undefined
  const occupied = session?.occupiedElsewhere === true
  const blocked = switcher.blocked && session?.current === false
  return (
    <div
      id={rowId(row)}
      ref={picked ? scrollIntoNearest : undefined}
      role="row"
      aria-selected={picked}
      aria-labelledby={bodyId}
      data-current={session?.current === true}
      data-occupied={occupied}
      data-blocked={blocked}
      data-pinned={session?.pin !== undefined}
      className={styles["session-browser-row"]}
    >
      <div
        id={bodyId}
        role="gridcell"
        aria-disabled={occupied}
        title={blocked ? switcher.blockedTitle : undefined}
        className={styles["session-browser-row-body"]}
        onClick={() => {
          onSelect(row)
        }}
        onDoubleClick={() => {
          if (session !== undefined) {
            switcher.onSwitch(session.sessionId)
          }
        }}
      >
        <SessionRowHeading heading={row.heading} weight="inherit" />
        {/* 群の見出しに出ている値（日付・作業ツリー名）は、2段目に重ねない。 */}
        <SessionRowFacts
          row={row}
          openedAt={switcher.openedAt}
          time={axis === "day" ? "clock" : "dated"}
          worktree={axis === "worktree" ? "never" : "always"}
        />
      </div>
      {session !== undefined && <SessionPinCell row={session} actions={actions} picked={picked} />}
    </div>
  )
}
