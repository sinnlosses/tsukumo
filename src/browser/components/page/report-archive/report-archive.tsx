// 見直しの画面（`#report`）の入口。保存した最終レポートを開き直して読む。
// 広い幅はページ全体を転がさず、一覧と紙が別々に転がる。狭い幅は一覧か紙のどちらか1つ。
// 新しいセリフは作らず、記録にも残さない。

import type { ReactElement, ReactNode } from "react"

import type { ArchivedReportRow } from "../../../../shared/session/report-archive.ts"
import { useDraftLineRequest } from "../../../stores/draft-line-request.ts"
import { clearArchivedReport, navigateTo } from "../../../stores/screen.tsx"
import { useSession } from "../../../stores/session.ts"
import { localTimeZoneId } from "../../../utils/clock.ts"
import { Button } from "../../ui/button/button.tsx"
import { Text } from "../../ui/text/text.tsx"
import { VisuallyHidden } from "../../ui/visually-hidden/visually-hidden.tsx"
import { ArchiveBar } from "./components/archive-bar/archive-bar.tsx"
import { ArchiveDeleteDialog } from "./components/archive-delete-dialog/archive-delete-dialog.tsx"
import { ArchiveList } from "./components/archive-list/archive-list.tsx"
import { ArchivePaper, type RenderArchiveSheet } from "./components/archive-paper/archive-paper.tsx"
import { ArchiveSearch } from "./components/archive-search/archive-search.tsx"
import { ArchiveStage } from "./components/archive-stage/archive-stage.tsx"
import { NO_ARCHIVE_FILTER } from "./domain/archive-filter.ts"
import { closingViewOf } from "./domain/closing-view.ts"
import { writtenAtOf } from "./domain/written-at.ts"
import { useArchiveDelete } from "./hooks/use-archive-delete.ts"
import { type ReportArchiveModel, useReportArchive } from "./hooks/use-report-archive.ts"
import styles from "./report-archive.module.css"

/** 締めのひとことの吹き出し。会話の画面の部品なので、画面の登録表が渡す。 */
export type RenderArchiveSpeech = (text: string, speakerName: string) => ReactNode

type ReportArchiveProps = {
  readonly renderSheet: RenderArchiveSheet
  readonly renderSpeech: RenderArchiveSpeech
}

export function ReportArchive(props: ReportArchiveProps): ReactElement {
  const model = useReportArchive()
  const { list } = model
  return (
    <main className={styles["report-archive"]}>
      <VisuallyHidden element="h1">レポート</VisuallyHidden>
      {list.kind === "unreadable" && <Notice>保存したレポートの保存先を読めません</Notice>}
      {list.kind === "listed" && list.rows.length === 0 && (
        <Notice>
          保存したレポートはまだありません。タスクの作業が終わると、最終レポートがここに残ります
        </Notice>
      )}
      {list.kind === "listed" && list.rows.length > 0 && (
        <Shelf model={model} renderSheet={props.renderSheet} renderSpeech={props.renderSpeech} />
      )}
    </main>
  )
}

/** 保存が1件以上あるときの一覧・紙・舞台・帯。 */
function Shelf(props: ReportArchiveProps & { readonly model: ReportArchiveModel }): ReactElement {
  const { model } = props
  const { paper, openId, phone } = model
  const deletion = useArchiveDelete(model)
  const character = useSession((session) => session.state.character)
  const packs = useSession((session) => session.state.characterPacks)
  const requestLine = useDraftLineRequest((request) => request.request)

  const report = paper.kind === "found" ? paper.report : undefined
  const closing = closingViewOf(report?.closing ?? { kind: "none" }, character, packs)
  const hidden = report !== undefined && !model.shown.some((row) => row.id === report.id)
  const writtenAt = report === undefined ? undefined : writtenAtOf(report, localTimeZoneId())
  const dated = writtenAt === undefined ? "" : `${writtenAt.date} ${writtenAt.time}`
  const notes = [
    ...(hidden && !phone ? [dated] : []),
    ...(closing.kind === "other-pack" ? [`書いたのは『${closing.writerName}』`] : []),
  ]

  const sheet = (
    <ArchivePaper
      view={paper}
      notes={notes}
      openedTaskId={model.openedTaskId}
      renderSheet={props.renderSheet}
    />
  )
  const stage = (
    <ArchiveStage expression={closing.kind === "speech" ? closing.expression : "default"} />
  )
  const bar = report !== undefined && (
    // 1件を替えるたびに、吹き出しと尾を作り直す。
    <ArchiveBar
      key={report.id}
      speech={closing.kind === "speech" && props.renderSpeech(closing.text, closing.speakerName)}
      failed={deletion.failedId === report.id}
      onDelete={() => deletion.ask({ ...report, kind: "readable" })}
      onAsk={() => {
        const taskId = model.openedTaskId === "" ? report.task.id : model.openedTaskId
        requestLine(`${writtenAt?.date ?? ""} の ${taskId} の最終レポートについて: `)
        navigateTo("conversation")
      }}
    />
  )
  const listPanel = (
    <ArchiveList
      rows={model.shown}
      epics={model.epics}
      word={model.filter.word}
      openId={openId}
      revealId={model.revealId}
      scrolledBy={phone ? "document" : "list"}
      head={<ArchiveSearch filter={model.filter} onChange={model.setFilter} />}
      foot={
        <>
          {model.shown.length === 0 && (
            <div className={styles["no-match"]}>
              <Text element="p" size="secondary" tone="ink-soft" weight="normal" className="">
                当てはまるレポートがありません
              </Text>
              <Button
                variant="secondary"
                size="label"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                className=""
                onClick={() => model.setFilter(NO_ARCHIVE_FILTER)}
              >
                条件を外す
              </Button>
            </div>
          )}
        </>
      }
      onOpen={model.onOpen}
      {...(deletion.failedId === undefined ? {} : { failedId: deletion.failedId })}
      onFilterEpic={(epic) =>
        model.setFilter({
          ...model.filter,
          epic: model.filter.epic?.id === epic.id ? undefined : epic,
        })
      }
      onFilterProject={(project) =>
        model.setFilter({
          ...model.filter,
          project: model.filter.project === project ? undefined : project,
        })
      }
      onDelete={deletion.ask}
    />
  )

  return (
    <>
      {!phone && (
        <>
          <div className={styles["column"]}>
            {listPanel}
            {openId !== "none" && stage}
          </div>
          {openId !== "none" && (
            <div className={styles["column"]}>
              {sheet}
              {bar}
            </div>
          )}
        </>
      )}
      {phone && openId === "none" && listPanel}
      {phone && openId !== "none" && (
        <>
          <div className={styles["back"]}>
            <Button
              variant="ghost"
              size="secondary"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              className=""
              onClick={clearArchivedReport}
            >
              一覧へ戻る
            </Button>
            <Text element="span" size="secondary" tone="ink-soft" weight="normal" className="">
              {dated}
            </Text>
          </div>
          {sheet}
          {stage}
          {bar}
        </>
      )}
      {deletion.target !== undefined && (
        <ArchiveDeleteDialog
          target={targetLabel(deletion.target)}
          onConfirm={deletion.confirm}
          onClose={deletion.close}
        />
      )}
    </>
  )
}

function targetLabel(row: ArchivedReportRow): string {
  const { date, time } = writtenAtOf(row, localTimeZoneId())
  return row.kind === "readable"
    ? `${date} ${time} の ${row.taskIds.join("・")} の最終レポート`
    : `${date} ${time} の開けないレポート`
}

function Notice(props: { readonly children: string }): ReactElement {
  return (
    <Text element="p" size="body" tone="ink-soft" weight="normal" className={styles["empty"] ?? ""}>
      {props.children}
    </Text>
  )
}
