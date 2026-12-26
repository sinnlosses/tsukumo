// 紙。開いた1件を、会話の画面の最終レポートと同じ描画で出す。

import type { ReactElement, ReactNode } from "react"

import type { ReportTask } from "../../../../../../shared/report/report-task.ts"
import type { ArchivedReport } from "../../../../../../shared/session/report-archive.ts"
import { PRE_REQUEST_TURN_ID } from "../../../../../../shared/session/turn.ts"
import { MarkerScopeContext } from "../../../../../features/report/marker-scope.ts"
import { Report } from "../../../../../features/report/report.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "./archive-paper.module.css"
import { archivedReportBody } from "./domain/archived-report-body.ts"

export type ArchivePaperView =
  | { readonly kind: "none" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "missing" }
  | { readonly kind: "found"; readonly report: ArchivedReport }

/** 紙の枠と頭の行。会話の画面の部品なので、画面の登録表が渡す。 */
export type RenderArchiveSheet = (
  task: Extract<ReportTask, { readonly kind: "task" }>,
  body: ReactNode,
) => ReactNode

/** 会話の画面のやり取りの番号（{@link PRE_REQUEST_TURN_ID} を含む）と重ならない値。出典と用語の行の `id` の頭になる。 */
const ARCHIVE_TURN_ID = PRE_REQUEST_TURN_ID - 1

const UNAVAILABLE_TEXT = {
  unreadable: "開けません",
  missing: "このレポートはもうありません",
} as const satisfies Record<"unreadable" | "missing", string>

export function ArchivePaper(props: {
  readonly view: ArchivePaperView
  /** 紙の頭に添える知らせ（書き手の名前・一覧に見えない1件の日付）。 */
  readonly notes: readonly string[]
  /** 印を付けるスライドのタスク。指さなければ空文字。 */
  readonly openedTaskId: string
  readonly renderSheet: RenderArchiveSheet
}): ReactElement {
  const { view } = props
  return (
    // 1件を替えるたびに、紙の中の開閉と転がした位置を持ち越さない。
    <div key={view.kind === "found" ? view.report.id : view.kind} className={styles["paper"]}>
      {(view.kind === "unreadable" || view.kind === "missing") && (
        <Text element="p" size="body" tone="ink-soft" weight="normal" className="">
          {UNAVAILABLE_TEXT[view.kind]}
        </Text>
      )}
      {view.kind === "found" && (
        <div className={styles["sheet"]}>
          {props.notes.map((note) => (
            <Text
              key={note}
              element="p"
              size="secondary"
              tone="ink-soft"
              weight="normal"
              className=""
            >
              {note}
            </Text>
          ))}
          {view.report.droppedCount > 0 && (
            <Text element="p" size="secondary" tone="state-warn" weight="normal" className="">
              今の形では描けない部品が {view.report.droppedCount} 件あります
            </Text>
          )}
          <MarkerScopeContext value="archive-">
            {props.renderSheet(
              view.report.task,
              <Report
                body={archivedReportBody(view.report)}
                outcome={view.report.task.outcome}
                reveal={false}
                turnId={ARCHIVE_TURN_ID}
                className=""
                revealClassName=""
                blockClassName=""
                {...(props.openedTaskId === "" ? {} : { openedTaskId: props.openedTaskId })}
              />,
            )}
          </MarkerScopeContext>
        </div>
      )}
    </div>
  )
}
