// 左の列のカードの題を押すと、カードの右に開くセッションの一覧。
// 上から、探す欄・群ごとの行・選んだ行のすぐ下のまとめ・切り替え画面を開くボタン。
//
// フォーカスは探す欄に残り、選んだ `row` を `aria-activedescendant` が指す。

import { useId, useRef, type ReactElement, type RefObject } from "react"

import { characterFaceInfo } from "../../../../../domain/character-face.ts"
import {
  SESSION_SEARCH_PLACEHOLDER,
  type SessionBrowserRow,
} from "../../../../../features/session-switcher/session-browser-group.ts"
import { sessionRowKey } from "../../../../../features/session-switcher/session-row-selection.ts"
import {
  SessionPinCell,
  SessionRowFacts,
  SessionRowHeading,
} from "../../../../../features/session-switcher/session-row.tsx"
import {
  DigestBody,
  SessionFacts,
  SwitchAction,
} from "../../../../../features/session-switcher/session-switcher-detail.tsx"
import {
  REPORT_ONLY_NOT_LISTED,
  type SessionListRow,
  type SessionReportOnlyRow,
  type SessionSwitcherRow,
} from "../../../../../features/session-switcher/session-switcher-row.ts"
import { SessionTitleEditor } from "../../../../../features/session-switcher/session-title-editor.tsx"
import { useSessionDigest } from "../../../../../features/session-switcher/use-session-digest.ts"
import { useSession } from "../../../../../stores/session.ts"
import { scrollIntoNearest } from "../../../../../utils/scroll-into-nearest.ts"
import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { MaximizeIcon, PinIcon, SearchIcon } from "../../../../ui/icon/icon.tsx"
import { Popover } from "../../../../ui/popover/popover.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { SearchField } from "../../../../ui/search-field/search-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { useSessionMenuList, type SessionMenuList } from "./hooks/use-session-menu-list.ts"
import { useSessionMenuPlace } from "./hooks/use-session-menu-place.ts"
import type { SessionMenuModel } from "./hooks/use-session-menu.ts"
import styles from "./report-outline.module.css"

const MENU_LABEL = "セッションを選ぶ"
const SEARCH_LABEL = "セッションを探す"
const NO_MATCH = "当たるセッションが無い"
const CURRENT_LABEL = "いま"
const OPEN_REPORT_LABEL = "レポートを開く"

type SessionMenuProps = Omit<SessionMenuModel, "onToggle">

export function SessionMenu({ titleRef, open, ...menu }: SessionMenuProps): ReactElement {
  const place = useSessionMenuPlace(open, titleRef)
  return (
    <Popover
      open={open}
      anchorRef={titleRef}
      ariaLabel={MENU_LABEL}
      width={place.width}
      placement={{ kind: "at", left: place.left, top: place.top }}
      hasAutoFocus
      onClose={menu.onClose}
      className=""
    >
      <SessionMenuBody {...menu} maxHeight={place.maxHeight} />
    </Popover>
  )
}

function SessionMenuBody({
  maxHeight,
  ...menu
}: Omit<SessionMenuProps, "titleRef" | "open"> & { readonly maxHeight: number }): ReactElement {
  const list = useSessionMenuList(menu)
  const { view, picked } = list
  const searchRef = useRef<HTMLInputElement>(null)
  const idPrefix = useId()
  const listId = `${idPrefix}-list`
  const rowId = (row: SessionListRow): string => `${idPrefix}-${sessionRowKey(row)}`

  return (
    <div className={styles["session-menu"]} style={{ maxBlockSize: `${String(maxHeight)}px` }}>
      <div className={styles["session-menu-search"]}>
        <SearchIcon />
        <SearchField
          ref={searchRef}
          label={SEARCH_LABEL}
          placeholder={SESSION_SEARCH_PLACEHOLDER}
          value={list.query}
          listId={listId}
          listRole="grid"
          activeOptionId={picked === undefined ? undefined : rowId(picked)}
          className={styles["session-menu-input"]}
          onChange={list.onSearch}
          onKeyDown={list.onKeyDown}
        />
      </div>
      <div className={styles["session-menu-list"]}>
        {view.rows.length === 0 && list.startingTitle === undefined && (
          <Text
            element="p"
            size="secondary"
            tone="ink-quiet"
            weight="inherit"
            className={styles["session-menu-empty"]}
          >
            {NO_MATCH}
          </Text>
        )}
        <div
          id={listId}
          role="grid"
          aria-label="セッション"
          onClickCapture={list.onClickCapture}
          onMouseDown={(event) => {
            // 行を押して探す欄からフォーカスが外れると、続けて押す ↑↓ と Enter が効かなくなる。
            // 題の入力欄は、止めるとキャレットを置けない。
            if (!(event.target instanceof HTMLInputElement)) {
              event.preventDefault()
            }
          }}
        >
          {list.startingTitle !== undefined && <StartingRow title={list.startingTitle} />}
          {view.groups.map((group) => (
            <div key={group.key} role="rowgroup" aria-label={group.label}>
              {/* いまの行は、群の見出しでなく行の2段目が「いま」を出す。 */}
              {group.key !== "current" && (
                <div className={styles["session-menu-group-label"]} aria-hidden="true">
                  {group.key === "pinned" && <PinIcon />}
                  {group.label}
                </div>
              )}
              {group.rows.map((row) => (
                <MenuRow
                  key={sessionRowKey(row)}
                  id={rowId(row)}
                  row={row}
                  list={list}
                  openedAt={menu.openedAt}
                  searchRef={searchRef}
                />
              ))}
            </div>
          ))}
        </div>
        {view.restCount > 0 && (
          <RowButton
            className={styles["session-menu-more"]}
            hover="self"
            onClick={list.onOpenBrowser}
          >
            <MaximizeIcon />
            {`ほかの ${String(view.restCount)} 件`}
          </RowButton>
        )}
      </div>
    </div>
  )
}

function StartingRow({ title }: { readonly title: string }): ReactElement {
  return (
    <div role="rowgroup" aria-label={CURRENT_LABEL}>
      <div role="row" className={styles["session-menu-row"]} data-current="true">
        <div role="gridcell" aria-disabled="true" className={styles["session-menu-row-body"]}>
          <SessionRowHeading heading={title} weight="semibold" />
        </div>
      </div>
    </div>
  )
}

function MenuRow({
  id,
  row,
  list,
  openedAt,
  searchRef,
}: {
  readonly id: string
  readonly row: SessionBrowserRow
  readonly list: SessionMenuList
  readonly openedAt: number
  readonly searchRef: RefObject<HTMLInputElement | null>
}): ReactElement {
  const bodyId = useId()
  const picked = list.picked !== undefined && sessionRowKey(list.picked) === sessionRowKey(row)
  const session = row.kind === "session" ? row : undefined
  const current = session?.current === true
  const occupied = session?.occupiedElsewhere === true
  const blocked = list.blocked && session !== undefined && !current
  const weight = current ? "semibold" : "normal"
  return (
    <div
      id={id}
      ref={picked ? scrollIntoNearest : undefined}
      role="row"
      aria-selected={picked}
      aria-labelledby={bodyId}
    >
      <div
        className={styles["session-menu-row"]}
        data-current={current}
        data-occupied={occupied}
        data-blocked={blocked}
        data-pinned={session?.pin !== undefined}
      >
        <div
          id={bodyId}
          role="gridcell"
          aria-disabled={occupied}
          title={blocked ? list.blockedTitle : undefined}
          className={styles["session-menu-row-body"]}
          onClick={(event) => {
            if (isInControl(event.target)) {
              return
            }
            list.onPick(row)
            searchRef.current?.focus()
          }}
        >
          {picked && session !== undefined ? (
            <SessionTitleEditor
              heading={session.heading}
              ownHeading={session.ownHeading}
              onRename={(title) => {
                list.actions.rename(session.sessionId, title)
              }}
              refusalTitle={list.actions.renameRefusalTitle(session)}
              place={{ kind: "row", weight }}
            />
          ) : (
            <SessionRowHeading heading={row.heading} weight={weight} />
          )}
          {/* 語があるあいだは、群の見出しが日付を出す。 */}
          <SessionRowFacts
            row={row}
            openedAt={openedAt}
            time={list.query.trim() === "" ? "dated" : "clock"}
            worktree="elsewhere"
          />
        </div>
        {session !== undefined && (
          <SessionPinCell row={session} actions={list.actions} picked={picked} />
        )}
      </div>
      {picked &&
        (row.kind === "session" ? (
          <MenuDigest row={row} list={list} />
        ) : (
          <ReportOnlyDigest row={row} list={list} />
        ))}
    </div>
  )
}

/** 行の中のボタンか入力欄を押したか。押しても行を選ばない。 */
function isInControl(target: EventTarget): boolean {
  return target instanceof Element && target.closest("button, input") !== null
}

function ReportOnlyDigest({
  row,
  list,
}: {
  readonly row: SessionReportOnlyRow
  readonly list: SessionMenuList
}): ReactElement {
  return (
    <div role="gridcell" className={styles["session-menu-digest"]}>
      <Text element="p" size="secondary" tone="ink-soft" weight="inherit" className="">
        {REPORT_ONLY_NOT_LISTED}
      </Text>
      <div className={styles["session-menu-digest-action"]}>
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className=""
          onClick={() => {
            list.onOpenReport(row.lastReportId)
          }}
        >
          {OPEN_REPORT_LABEL}
        </Button>
      </div>
    </div>
  )
}

/** 選んだ行のまとめ。行に出ている題・タスクの番号・作業ツリー名は出さない。 */
function MenuDigest({
  row,
  list,
}: {
  readonly row: SessionSwitcherRow
  readonly list: SessionMenuList
}): ReactElement {
  const digest = useSessionDigest({ kind: "session", sessionId: row.sessionId })
  const character = characterFaceInfo(useSession((session) => session.state.character))
  return (
    <div role="gridcell" className={styles["session-menu-digest"]}>
      <SessionFacts
        facts={[
          row.shortId,
          row.rangeLabel,
          ...(digest.kind === "known" ? [`依頼 ${String(digest.requestCount)}`] : []),
        ]}
      />
      <DigestBody
        digest={digest}
        face={
          <CharacterFace
            url={character.url}
            alt={character.alt}
            className={styles["session-menu-face"]}
          />
        }
      />
      <div className={styles["session-menu-digest-action"]}>
        <SwitchAction
          row={row}
          blocked={list.blocked}
          blockedTitle={list.blockedTitle}
          onSwitch={() => {
            list.onSwitch(row)
          }}
        />
      </div>
    </div>
  )
}
