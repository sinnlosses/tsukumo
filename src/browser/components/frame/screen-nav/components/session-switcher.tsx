// セッションの切り替え画面。帯の札を押すと開くモーダル。
// ↑↓ で選び、Enter で切り替え、Esc で閉じる（Esc と外側のクリックは `<Dialog>` が持つ）。
//
// 中身（`SessionSwitcherBody`）は開いている間だけ描く。
// 閉じて開き直すと並べ方と選びが初めに戻り、選んだ1件の中身も取り直す。
//
// 狭い画面は一覧と1件のまとめを入れ替えて出す。出さないほうは描かず、その中身の要求も出さない。

import { Search } from "lucide-react"
import { useId, useRef, type ReactElement } from "react"

import type { CharacterFaceInfo } from "../../../../domain/character-face.ts"
import type {
  SessionBrowserAxis,
  SessionBrowserScope,
} from "../../../../features/session-switcher/session-browser-group.ts"
import { sessionRowKey } from "../../../../features/session-switcher/session-row-selection.ts"
import type { SessionListRow } from "../../../../features/session-switcher/session-switcher-row.ts"
import { useSessionRowActions } from "../../../../features/session-switcher/use-session-row-action.ts"
import { usePhoneWidth } from "../../../../hooks/use-phone-width.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Dialog } from "../../../ui/dialog/dialog.tsx"
import { ChevronLeftIcon, CloseIcon } from "../../../ui/icon/icon.tsx"
import { Kbd } from "../../../ui/kbd/kbd.tsx"
import { SearchField } from "../../../ui/search-field/search-field.tsx"
import { SegmentedControl } from "../../../ui/segmented-control/segmented-control.tsx"
import { Text } from "../../../ui/text/text.tsx"
import {
  useSessionSwitcherSelection,
  type SessionSwitcherSelection,
} from "../hooks/use-session-switcher-selection.ts"
import type { ScreenNavSessionSwitcher } from "../hooks/use-session-switcher.ts"
import { ReportOnlyPane } from "./report-only-pane.tsx"
import { SessionBrowserList } from "./session-browser-list.tsx"
import { SessionPane } from "./session-pane.tsx"
import styles from "./session-switcher.module.css"

type SessionSwitcherProps = {
  readonly switcher: ScreenNavSessionSwitcher
  /** 最後のセリフの前に出す、いまのキャラクターの顔と名前。 */
  readonly character: CharacterFaceInfo
}

const DIALOG_LABEL = "セッションを切り替える"
const SEARCH_PLACEHOLDER = "ID・題・タスク番号・作業ツリー名で探す"
const NEW_SESSION_LABEL = "＋ 新しいセッション"

const AXIS_ITEMS = [
  { value: "day", label: "日付" },
  { value: "worktree", label: "作業ツリー" },
  { value: "task", label: "タスク" },
] as const satisfies readonly { readonly value: SessionBrowserAxis; readonly label: string }[]

const SCOPE_ITEMS = [
  { value: "all", label: "すべて" },
  { value: "here", label: "この作業ツリー" },
] as const satisfies readonly { readonly value: SessionBrowserScope; readonly label: string }[]

export function SessionSwitcher(props: SessionSwitcherProps): ReactElement {
  const { switcher } = props
  return (
    <Dialog
      open={switcher.open}
      ariaLabel={DIALOG_LABEL}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={switcher.onClose}
      className={styles["session-switcher"]}
    >
      {switcher.open && <SessionSwitcherBody switcher={switcher} character={props.character} />}
    </Dialog>
  )
}

function SessionSwitcherBody(props: SessionSwitcherProps): ReactElement {
  const { switcher, character } = props
  const selection = useSessionSwitcherSelection(switcher.rows, switcher.onSwitch, switcher.chosen)
  const { filter, view, selected } = selection
  const actions = useSessionRowActions()
  const phone = usePhoneWidth()
  const summaryOnly = phone && selection.pane === "summary" && selected !== undefined
  const listOnly = phone && !summaryOnly
  const searchRef = useRef<HTMLInputElement>(null)
  const idPrefix = useId()
  const listId = `${idPrefix}-list`
  const rowId = (row: SessionListRow): string => `${idPrefix}-${sessionRowKey(row)}`

  return (
    <div className={styles["session-switcher-frame"]}>
      <div className={styles["session-switcher-search"]}>
        <Search size={18} strokeWidth={2} aria-hidden="true" />
        <SearchField
          ref={searchRef}
          label="セッションを探す"
          placeholder={SEARCH_PLACEHOLDER}
          value={filter.query}
          listId={listId}
          listRole="grid"
          activeOptionId={selected === undefined || summaryOnly ? undefined : rowId(selected)}
          hasAutoFocus
          className={styles["session-switcher-input"]}
          onChange={(query) => {
            selection.onNarrow({ query })
          }}
          onKeyDown={selection.onKeyDown}
        />
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={switcher.blocked}
          disclosure={{ kind: "none" }}
          title={switcher.blockedTitle}
          className={styles["session-switcher-new"]}
          onClick={switcher.onStartNew}
        >
          {NEW_SESSION_LABEL}
        </Button>
        <Button
          variant="ghost"
          size="secondary"
          pressed="none"
          disabled={false}
          ariaLabel="閉じる"
          disclosure={{ kind: "none" }}
          className={styles["session-switcher-close"]}
          onClick={switcher.onClose}
        >
          <CloseIcon />
        </Button>
      </div>
      <SwitcherTools selection={selection} phone={phone} />
      <div className={styles["session-switcher-columns"]}>
        {!summaryOnly && (
          <SessionBrowserList
            listId={listId}
            rowId={rowId}
            switcher={switcher}
            axis={filter.axis}
            view={view}
            selected={selected}
            actions={actions}
            onSelect={(row) => {
              selection.onSelect(row)
              // 狭い画面で探す欄へ移すと、まとめに替わるところで画面のキーボードが開く。
              if (!phone) {
                searchRef.current?.focus()
              }
            }}
            onExtend={selection.onExtend}
          />
        )}
        {!listOnly && selected !== undefined && (
          // 転がした位置を次の行へ持ち越さない。
          <div key={sessionRowKey(selected)} className={styles["session-switcher-detail"]}>
            {summaryOnly && (
              <Button
                variant="ghost"
                size="secondary"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                hasMountFocus
                className={styles["session-switcher-back"]}
                onClick={selection.onReturn}
              >
                <ChevronLeftIcon />
                戻る
              </Button>
            )}
            {selected.kind === "session" ? (
              <SessionPane
                row={selected}
                switcher={switcher}
                character={character}
                actions={actions}
              />
            ) : (
              <ReportOnlyPane row={selected} switcher={switcher} />
            )}
          </div>
        )}
      </div>
      <div className={styles["session-switcher-hints"]}>
        <Text element="span" size="inherit" tone="inherit" weight="inherit" className="">
          <Kbd keys="↑" /> <Kbd keys="↓" /> 選ぶ
        </Text>
        <Text element="span" size="inherit" tone="inherit" weight="inherit" className="">
          <Kbd keys="Enter" /> 切り替える
        </Text>
        <Text element="span" size="inherit" tone="inherit" weight="inherit" className="">
          <Kbd keys="Esc" /> 閉じる
        </Text>
      </div>
    </div>
  )
}

function SwitcherTools({
  selection,
  phone,
}: {
  readonly selection: SessionSwitcherSelection
  readonly phone: boolean
}): ReactElement {
  const { filter, view, onNarrow } = selection
  const size = phone ? "lg" : "sm"
  return (
    <div className={styles["session-switcher-tools"]}>
      <SegmentedControl
        label="並べる軸"
        value={filter.axis}
        items={AXIS_ITEMS}
        size={size}
        fit="content"
        onChange={(axis) => {
          onNarrow({ axis })
        }}
      />
      <SegmentedControl
        label="範囲"
        value={filter.scope}
        items={SCOPE_ITEMS}
        size={size}
        fit="content"
        onChange={(scope) => {
          onNarrow({ scope })
        }}
      />
      <span className={styles["session-switcher-count"]}>{`${String(view.matchCount)}件`}</span>
    </div>
  )
}
