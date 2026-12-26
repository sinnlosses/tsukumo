// 仕事のターンの終わりに、そのターンの最後の `task` のある `report` を保存する係。駆動1代に1つ。
// 書き込みは頼むだけで待たないので、ターンの終わりは遅れない。

import { pick, unique, uniqueBy } from "remeda"

import type { UnshelvedImage } from "../../../../shared/report/report-image.ts"
import type { PromptImageMediaType } from "../../../../shared/session-driver/prompt-image.ts"
import { runningRunsOf, settledLanesOf } from "../../../../shared/session/lane-work-plan.ts"
import type { Lane } from "../../../../shared/session/lane.ts"
import type {
  ArchivedReportClosing,
  ArchivedReportImage,
  ReportArchiveEntry,
} from "../../../../shared/session/report-archive.ts"
import { reportTimingOf } from "../../../../shared/session/report-timing.ts"
import type { ReportClosing } from "../../../../shared/session/session-event-report.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { SessionRecord } from "../../../../shared/session/session-record.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import type { ReportImageShelf } from "../image/report-image-shelf.ts"
import type { ReportArchiveImageCopy, ReportArchiveWriter } from "./report-archive-port.ts"

export type ReportArchiver = {
  /** 受理されたイベントを1件ずつ見る（復元した再生は渡さない）。`state` は `event` を畳んだあとの姿。 */
  readonly observe: (state: SessionState, event: SessionEvent, at: number) => void
}

type ReportRecord = Extract<SessionRecord, { readonly kind: "report" }>

/** そのターンの最後の `report`。`closing` はイベントにだけあり、記録から引けない。 */
type HeldReport = { readonly toolUseId: string; readonly closing: ReportClosing }

/** 今のやり取りで保存した1件。`lanes` は `taskIds` に載せたレーン。 */
type SavedReport = {
  readonly toolUseId: string
  readonly lanes: readonly Lane[]
  readonly entry: ReportArchiveEntry
}

const IMAGE_EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
} as const satisfies Record<PromptImageMediaType, string>

export function createReportArchiver(deps: {
  readonly archive: ReportArchiveWriter
  readonly findImage: ReportImageShelf["find"]
  readonly project: string
}): ReportArchiver {
  let held: HeldReport | undefined = undefined
  let saved: readonly SavedReport[] = []

  return {
    observe: (state, event, at) => {
      switch (event.kind) {
        case "request":
          held = undefined
          saved = []
          return
        case "report":
          held =
            event.task.kind === "task"
              ? { toolUseId: event.toolUseId, closing: event.closing }
              : undefined
          return
        case "turn-finished": {
          // `report` の無い続きのターンで同じ1件をもう一度書かないよう、取り出したら空に戻す。
          const last = held
          held = undefined
          if (last !== undefined) {
            save(state, last, at)
          }
          return
        }
        case "report-change-summary":
        case "report-verification":
        case "report-map":
          refresh(state, event.toolUseId)
          return
        default:
          return
      }
    },
  }

  function save(state: SessionState, { toolUseId, closing }: HeldReport, at: number): void {
    const record = reportRecordOf(state, toolUseId)
    if (
      state.chatMode ||
      state.session.kind === "starting" ||
      record === undefined ||
      record.task.kind === "none"
    ) {
      return
    }
    const id = deps.archive.issueId(at, toolUseId)
    if (id === undefined) {
      return
    }
    const { task } = record
    const replaced = saved.find(({ entry }) => entry.task.id === task.id)
    const others = saved.filter((other) => other !== replaced)
    const lanes = coveredLanesOf(state, replaced, others)
    const { images, copies, released } = archivedImagesOf(record, deps.findImage)
    const entry: ReportArchiveEntry = {
      id,
      at,
      sessionId: state.session.sessionId,
      project: deps.project,
      task,
      taskIds: [
        task.id,
        ...unique(lanes.map(({ taskId }) => taskId).filter((it) => it !== task.id)),
      ],
      conclusion: record.conclusion,
      content: {
        ...pick(record, [
          "keyFigures",
          "favor",
          "checks",
          "components",
          "changeSummary",
          "verification",
          "map",
        ]),
        unshelvedImages: [...record.unshelvedImages, ...released],
      },
      timing: reportTimingOf(state.records, record),
      images,
      closing: archivedClosingOf(state, closing),
    }
    saved = [...others, { toolUseId, lanes, entry }]
    void deps.archive.put(entry, copies, replaced?.entry.id)
  }

  /** ターンの終わりより後に届く値だけを、書いた1件に写す。 */
  function refresh(state: SessionState, toolUseId: string): void {
    const written = saved.find((other) => other.toolUseId === toolUseId)
    const record = reportRecordOf(state, toolUseId)
    if (written === undefined || record === undefined) {
      return
    }
    const entry: ReportArchiveEntry = {
      ...written.entry,
      content: {
        ...written.entry.content,
        ...pick(record, ["changeSummary", "verification", "map"]),
      },
      timing: reportTimingOf(state.records, record),
    }
    saved = saved.map((other) => (other === written ? { ...other, entry } : other))
    void deps.archive.rewrite(entry)
  }
}

function reportRecordOf(
  { records }: Pick<SessionState, "records">,
  toolUseId: string,
): ReportRecord | undefined {
  return records.findLast(
    (record): record is ReportRecord => record.kind === "report" && record.toolUseId === toolUseId,
  )
}

/**
 * 1件が覆うレーン。置き換える前の1件から引き継ぎ、いま決着しているレーンを足す。
 * 止めて再開したレーンを再開したほうの報告にも載せるため、ほかの1件に載ったかはタスクの ID でなく実行で見る。
 */
function coveredLanesOf(
  state: SessionState,
  replaced: SavedReport | undefined,
  others: readonly SavedReport[],
): readonly Lane[] {
  const taken = new Set(others.flatMap((other) => other.lanes.map(({ run }) => run)))
  const settled = settledLanesOf(state.records, runningRunsOf(state.backgroundTasks), state.tasks)
  return uniqueBy(
    [...(replaced?.lanes ?? []), ...settled.filter(({ run }) => !taken.has(run))],
    ({ run }) => run,
  )
}

/** 格納先に残っている画像を番号のファイル名に当てる。合計の上限で押し出された画像は `released` に回す。 */
function archivedImagesOf(
  record: ReportRecord,
  findImage: ReportImageShelf["find"],
): {
  readonly images: readonly ArchivedReportImage[]
  readonly copies: readonly ReportArchiveImageCopy[]
  readonly released: readonly UnshelvedImage[]
} {
  const kept = record.imageSizes.flatMap((size) => {
    const image = findImage(record.toolUseId, size.path)
    return image === undefined ? [] : [{ size, image }]
  })
  const named = kept.map(({ size, image }, index) => ({
    size,
    image,
    file: `${String(index + 1)}.${IMAGE_EXTENSIONS[image.mediaType]}`,
  }))
  const keptPaths = new Set(kept.map(({ size }) => size.path))
  return {
    images: named.map(({ size, file }) => ({ ...size, file })),
    copies: named.map(({ file, image }) => ({ file, image })),
    released: record.imageSizes
      .filter(({ path }) => !keptPaths.has(path))
      .map(({ path }) => ({ path, cause: "released" })),
  }
}

function archivedClosingOf(state: SessionState, closing: ReportClosing): ArchivedReportClosing {
  const pack = state.character?.pack
  return closing.kind === "none" || pack === undefined
    ? { kind: "none" }
    : { kind: "speech", pack, text: closing.text, expression: closing.expression }
}
