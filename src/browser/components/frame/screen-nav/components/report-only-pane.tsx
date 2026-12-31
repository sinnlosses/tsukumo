// 切り替え画面の右の欄のうち、レポートだけの行を選んだときの中身（保存した最終レポートの一覧と、それぞれを開くボタン）。

import type { ReactElement } from "react"

import { SessionFacts } from "../../../../features/session-switcher/session-switcher-detail.tsx"
import {
  REPORT_ONLY_NOT_LISTED,
  type SessionReportOnlyRow,
} from "../../../../features/session-switcher/session-switcher-row.ts"
import { dayAwareClockTime } from "../../../../utils/clock.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Heading } from "../../../ui/heading/heading.tsx"
import { CheckIcon } from "../../../ui/icon/icon.tsx"
import { Text } from "../../../ui/text/text.tsx"
import { useSavedReportList } from "../hooks/use-saved-report-list.ts"
import type { ScreenNavSessionSwitcher } from "../hooks/use-session-switcher.ts"
import { PaneNote, PanePart } from "./session-pane-part.tsx"
import styles from "./session-pane.module.css"

const REPORTS_LABEL = "最終レポート"
const OPEN_LABEL = "レポートを開く"
const LOADING = "読み込み中…"
const UNREADABLE = "保存したレポートの一覧は読めなかった"
const NO_REPORTS = "保存したレポートが一覧に見つからない"

type ReportOnlyPaneProps = {
  readonly row: SessionReportOnlyRow
  readonly switcher: ScreenNavSessionSwitcher
}

export function ReportOnlyPane({ row, switcher }: ReportOnlyPaneProps): ReactElement {
  return (
    <section className={styles["session-pane-head"]} aria-label={`セッション ${row.shortId}`}>
      <Heading level={3} tone="ink" weight="semibold" className={styles["session-pane-title"]}>
        {row.heading}
      </Heading>
      <SessionFacts
        facts={[row.shortId, row.timeLabel, `レポート ${String(row.reportCount)}`, ...row.taskIds]}
      />
      <Text element="p" size="secondary" tone="ink-soft" weight="inherit" className="">
        {REPORT_ONLY_NOT_LISTED}
      </Text>
      <PanePart label={REPORTS_LABEL}>
        <ReportList row={row} switcher={switcher} />
      </PanePart>
    </section>
  )
}

function ReportList({ row, switcher }: ReportOnlyPaneProps): ReactElement {
  const view = useSavedReportList(row.key)
  if (view.kind === "loading") {
    return <PaneNote>{LOADING}</PaneNote>
  }
  if (view.kind === "unreadable" || view.reports.length === 0) {
    return (
      <div className={styles["session-pane-fallback"]}>
        <PaneNote>{view.kind === "unreadable" ? UNREADABLE : NO_REPORTS}</PaneNote>
        <OpenReportButton
          name={OPEN_LABEL}
          onOpen={() => {
            switcher.onOpenReport(row.lastReportId)
          }}
        />
      </div>
    )
  }
  return (
    <ul className={styles["session-pane-steps"]}>
      {view.reports.map((report) => {
        const time = dayAwareClockTime(report.at, switcher.openedAt)
        return (
          <li key={report.id} className={styles["session-pane-step"]} data-action="true">
            <span className={styles["session-pane-step-mark"]} aria-hidden="true">
              <CheckIcon />
            </span>
            <span>{report.conclusion}</span>
            <OpenReportButton
              name={`${time} の${OPEN_LABEL}`}
              onOpen={() => {
                switcher.onOpenReport(report.id)
              }}
            />
            <span className={styles["session-pane-step-note"]}>
              {[time, ...report.taskIds, report.task.name].join(" ")}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function OpenReportButton(props: {
  readonly name: string
  readonly onOpen: () => void
}): ReactElement {
  return (
    <Button
      variant="secondary"
      size="secondary"
      pressed="none"
      disabled={false}
      ariaLabel={props.name}
      disclosure={{ kind: "none" }}
      className={styles["session-pane-open"]}
      onClick={props.onOpen}
    >
      {OPEN_LABEL}
    </Button>
  )
}
