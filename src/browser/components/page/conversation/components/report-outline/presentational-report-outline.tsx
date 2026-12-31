// やり取りの列の器。
// 左の列の上に、集計期間の中のやり取りと、読んでいるやり取りの見出しの一覧を置く。
// 高さは立ち絵と左上の席に被らないところで止まり（配置先の `<ConversationLayout>` が決める）、超えた分は一覧だけが転がる。
// 狭い画面（760px 以下）では左の列ごと出さない。
// 頭はいまのセッションの題のボタンと畳むボタンで、畳むと頭だけが残る。

import clsx from "clsx"
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react"
import type { ReactElement, Ref } from "react"

import { withOccurrenceKeys } from "../../../../../domain/occurrence-key.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { TURN_RESULT_MARKS } from "../../domain/turn-result-mark.ts"
import {
  TURN_ROW_ATTRIBUTE,
  type ReportOutlineModel,
  type ReportOutlineReportRow,
  type ReportOutlineRow,
  type ReportOutlineTurnRow,
} from "./hooks/use-report-outline.ts"
import styles from "./report-outline.module.css"

const OUTLINE_LABEL = "やり取り"
const EMPTY_LINE = "依頼を送ると、ここに並ぶ"
const SESSION_MENU_LABEL = "セッションを選ぶ"
const COLLAPSE_LABEL = "やり取りを畳む"
const EXPAND_LABEL = "やり取りを開く"

const TURN_STEP_KEY_HINT = "前後のやり取りへは [ ] キー"
const HEADING_STEP_KEY_HINT = "レポートの見出しへは { } キー"

const ACTIVE_TURN_MARK = "●"

const REPORT_LABEL_TEXT = {
  final: "最終",
  interim: "レポート",
} as const satisfies Record<"final" | "interim", string>

/** 頭の題のボタン。押すとセッションの一覧が開く。 */
type OutlineTitleButton = {
  readonly title: string
  readonly buttonRef: Ref<HTMLButtonElement>
  readonly expanded: boolean
  readonly onPress: () => void
}

type PresentationalReportOutlineProps = ReportOutlineModel & {
  readonly titleButton: OutlineTitleButton
  /** 並びの前にあって出していないやり取りの数（`useHiddenTurnCount`）。 */
  readonly hiddenTurnCount: number
}

/**
 * props はここだけ分解して受ける。
 * ref を持つ入れ物を `props.navRef` の形で描画中に読むと、lint の `react(refs)` が落ちるため。
 * 本文の器（`contentRef`）は列の外（メインビューの根）に結ぶので、ここでは受けない。
 */
export function PresentationalReportOutline({
  turnRows,
  onSelectTurn,
  reportRow,
  onSelectReport,
  rows,
  navRef,
  listRef,
  onNavKeyDown,
  onSelect,
  collapsed,
  onToggleCollapse,
  titleButton,
  hiddenTurnCount,
}: PresentationalReportOutlineProps): ReactElement {
  return (
    <nav
      className={styles["outline-nav"]}
      aria-label={OUTLINE_LABEL}
      data-outline-collapsed={collapsed}
      ref={navRef}
      onKeyDown={onNavKeyDown}
    >
      <OutlineHead titleButton={titleButton} toggle={{ collapsed, onToggle: onToggleCollapse }} />
      {!collapsed && (
        <div className={styles["outline-list"]} ref={listRef}>
          {hiddenTurnCount > 0 && (
            <Text
              element="p"
              size="secondary"
              tone="ink-quiet"
              weight="inherit"
              className={styles["outline-hidden-turns"]}
            >
              これより前の {hiddenTurnCount}&nbsp;件は表示していない
            </Text>
          )}
          {turnRows.map((turn) => (
            <div
              key={turn.id}
              className={clsx(styles["outline-turn-group"], turn.isActive && styles["is-active"])}
            >
              <TurnRow turn={turn} onSelectTurn={onSelectTurn} />
              {turn.isActive && (
                <HeadingRows
                  reportRow={reportRow}
                  onSelectReport={onSelectReport}
                  rows={rows}
                  onSelect={onSelect}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </nav>
  )
}

/** やり取りの並びを出さない場面の列。`empty` は、やり取りが1件も無いか。 */
export function OutlineBand({
  titleButton,
  empty,
}: {
  readonly titleButton: OutlineTitleButton
  readonly empty: boolean
}): ReactElement {
  return (
    <nav
      className={styles["outline-nav"]}
      aria-label={OUTLINE_LABEL}
      data-outline-collapsed={!empty}
    >
      <OutlineHead titleButton={titleButton} />
      {empty && (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["outline-empty"]}
        >
          {EMPTY_LINE}
        </Text>
      )}
    </nav>
  )
}

function OutlineHead({
  titleButton,
  toggle,
}: {
  readonly titleButton: OutlineTitleButton
  /** 畳むボタン。並びを出さない場面には無い。 */
  readonly toggle?: { readonly collapsed: boolean; readonly onToggle: () => void }
}): ReactElement {
  return (
    <div className={styles["outline-list-head"]}>
      <RowButton
        buttonRef={titleButton.buttonRef}
        className={styles["outline-title"]}
        hover="self"
        disclosure={{ kind: "expander", expanded: titleButton.expanded }}
        ariaLabel={`${titleButton.title}（${SESSION_MENU_LABEL}）`}
        title={TURN_STEP_KEY_HINT}
        onClick={titleButton.onPress}
      >
        <span className={styles["outline-title-text"]}>{titleButton.title}</span>
        <ChevronsUpDown
          size={15}
          strokeWidth={2}
          aria-hidden="true"
          className={styles["outline-title-icon"]}
        />
      </RowButton>
      {toggle !== undefined && (
        <Button
          variant="ghost"
          size="action"
          pressed="none"
          disabled={false}
          ariaLabel={toggle.collapsed ? EXPAND_LABEL : COLLAPSE_LABEL}
          disclosure={{ kind: "expander", expanded: !toggle.collapsed }}
          className={styles["outline-toggle"]}
          onClick={toggle.onToggle}
        >
          {toggle.collapsed ? (
            <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
          ) : (
            <ChevronUp size={14} strokeWidth={2} aria-hidden="true" />
          )}
        </Button>
      )}
    </div>
  )
}

function TurnRow(props: {
  readonly turn: ReportOutlineTurnRow
  readonly onSelectTurn: (turnId: number) => void
}): ReactElement {
  const { turn } = props
  const result = TURN_RESULT_MARKS[turn.result]
  return (
    <RowButton
      className={styles["outline-turn"]}
      hover="self"
      attributes={{ [TURN_ROW_ATTRIBUTE]: String(turn.id), "data-result": turn.result }}
      current={turn.isActive ? true : undefined}
      ariaLabel={`${result.label}: ${turn.title}${turn.asideCount > 0 ? `（補足メッセージ ${String(turn.asideCount)}件）` : ""}`}
      onClick={() => {
        props.onSelectTurn(turn.id)
      }}
    >
      <span className={styles["outline-turn-mark"]} aria-hidden="true">
        {turn.isActive ? ACTIVE_TURN_MARK : result.mark}
      </span>
      <span className={styles["outline-turn-body"]}>
        <span className={styles["outline-row-text"]}>{turn.title}</span>
        {turn.asideCount > 0 && (
          <span className={styles["outline-turn-aside"]} aria-hidden="true">
            {`脇 ${String(turn.asideCount)}`}
          </span>
        )}
      </span>
    </RowButton>
  )
}

function HeadingRows(props: {
  readonly reportRow: ReportOutlineReportRow
  readonly onSelectReport: () => void
  readonly rows: readonly ReportOutlineRow[]
  readonly onSelect: (index: number) => void
}): ReactElement {
  const { reportRow } = props
  return (
    <>
      {reportRow.kind === "shown" && (
        <RowButton
          className={styles["outline-row"]}
          hover="self"
          attributes={{ "data-level": "report" }}
          current={reportRow.isActive ? "location" : undefined}
          title={HEADING_STEP_KEY_HINT}
          onClick={props.onSelectReport}
        >
          <span className={styles["outline-row-mark"]} aria-hidden="true" />
          <span className={styles["outline-report-label"]}>
            {REPORT_LABEL_TEXT[reportRow.label]}
          </span>
          <span className={styles["outline-row-text"]}>{reportRow.title}</span>
        </RowButton>
      )}
      {withOccurrenceKeys(props.rows, (row) => `${row.level}:${row.text}`).map(
        ({ key, item: row }) => (
          <RowButton
            key={key}
            className={styles["outline-row"]}
            hover="self"
            attributes={{
              "data-level": row.level,
              ...(row.inActiveSection && { "data-in-section": "" }),
            }}
            current={row.isActive ? "location" : undefined}
            onClick={() => {
              props.onSelect(row.headingIndex)
            }}
          >
            <span className={styles["outline-row-mark"]} aria-hidden="true" />
            <span className={styles["outline-row-text"]}>{row.text}</span>
          </RowButton>
        ),
      )}
    </>
  )
}
