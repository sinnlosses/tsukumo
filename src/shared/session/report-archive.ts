// 保存するタスクの最終レポート1件の ID と値の形。書いた値の出し先は見直しのページと手続きの応答だけで、claude へは渡さない。

import { z } from "zod"

import type { CharacterPackName } from "../character-pack/character-pack-name.ts"
import type { Expression } from "../character-pack/expression.ts"
import { isPathSafeToolUseId, type ReportImageSize } from "../report/report-image.ts"
import type { ReportTask } from "../report/report-task.ts"
import type { ReportTiming } from "./report-timing.ts"
import type { SessionId } from "./session-id.ts"
import type { SessionRecord } from "./session-record.ts"

/**
 * 保存した1件の ID（`<YYYY-MM-DD>-<HHmmss>-<toolUseId>`）。
 * 検査を通った文字列だけがディレクトリのパスになるので、作れるのは {@link parseReportArchiveId} を通した文字列だけ。
 */
export type ReportArchiveId = string & { readonly __brand: "ReportArchiveId" }

/** 保存した1件の一覧に出す欄。`taskIds` は `task.id` が先頭。 */
export type ArchivedReportHead = {
  readonly id: ReportArchiveId
  /** 保存した時刻（エポックミリ秒）。 */
  readonly at: number
  readonly sessionId: SessionId
  /** リポジトリの名前。パスは持たない。 */
  readonly project: string
  readonly task: Extract<ReportTask, { readonly kind: "task" }>
  readonly taskIds: readonly [string, ...string[]]
  readonly conclusion: string
}

/** 写した画像1枚。`path` は書き手が書いたままのパス、`file` は写したファイルの名前。 */
export type ArchivedReportImage = ReportImageSize & { readonly file: string }

/** 書く1件。描画に使う値だけを持ち、依頼の文とツールの入出力は持たない。 */
export type ReportArchiveEntry = ArchivedReportHead & {
  readonly content: Pick<
    Extract<SessionRecord, { readonly kind: "report" }>,
    | "keyFigures"
    | "favor"
    | "checks"
    | "components"
    | "changeSummary"
    | "verification"
    | "map"
    | "unshelvedImages"
  >
  readonly timing: ReportTiming
  readonly images: readonly ArchivedReportImage[]
  readonly closing: ArchivedReportClosing
}

/** 締めのセリフ。`pack` はセリフを言ったキャラクターのパック。 */
export type ArchivedReportClosing =
  | { readonly kind: "none" }
  | {
      readonly kind: "speech"
      readonly pack: CharacterPackName
      readonly text: string
      readonly expression: Expression
    }

/** 読み戻した1件。`droppedCount` は今の形では描けない部品の数で、読むたびに数える。 */
export type ArchivedReport = ReportArchiveEntry & { readonly droppedCount: number }

/** 一覧の1行。`unreadable` は、形の版が違う・壊れている・`report.json` が無い1件。 */
export type ArchivedReportRow =
  | ({ readonly kind: "readable" } & ArchivedReportHead)
  | { readonly kind: "unreadable"; readonly id: ReportArchiveId }

/** 新しい順の一覧。`unreadable` は保存先そのものを読めなかったときで、1件も無い一覧とは別。 */
export type ArchivedReportListing =
  | { readonly kind: "listed"; readonly rows: readonly ArchivedReportRow[] }
  | { readonly kind: "unreadable" }

export type ArchivedReportReading =
  | { readonly kind: "found"; readonly report: ArchivedReport }
  | { readonly kind: "unreadable" }
  | { readonly kind: "missing" }

/** 契約で保存した1件の ID を受ける schema。出力は {@link ReportArchiveId}。 */
export const reportArchiveIdSchema = z.string().refine(isReportArchiveId)

/** `GET /report-archive-image/<ID>/<番号>.<拡張子>?t=<起動トークン>` の接頭辞。 */
export const REPORT_ARCHIVE_IMAGE_PATH_PREFIX = "/report-archive-image/"

/** 写した画像1枚の経路（起動トークンは付けない。付けるのは取りに行く側）。 */
export function reportArchiveImagePath(id: ReportArchiveId, file: string): string {
  return `${REPORT_ARCHIVE_IMAGE_PATH_PREFIX}${encodeURIComponent(id)}/${file}`
}

/** 保存した1件の ID の綴りなら検査済みの型にして返す。 */
export function parseReportArchiveId(value: string): ReportArchiveId | undefined {
  return isReportArchiveId(value) ? value : undefined
}

/** 接頭辞より後ろを、1件の ID と写した画像のファイル名に読む。形が違えば undefined（配る側が 404 にする）。 */
export function readReportArchiveImageRoute(
  rest: string,
): { readonly id: ReportArchiveId; readonly file: string } | undefined {
  const [idText = "", file = "", ...extra] = rest.split("/")
  const id = parseReportArchiveId(idText)
  return id !== undefined && extra.length === 0 && ARCHIVED_IMAGE_FILE_PATTERN.test(file)
    ? { id, file }
    : undefined
}

function isReportArchiveId(value: string): value is ReportArchiveId {
  const toolUseId = REPORT_ARCHIVE_ID_PATTERN.exec(value)?.[1]
  return toolUseId !== undefined && isPathSafeToolUseId(toolUseId)
}

const REPORT_ARCHIVE_ID_PATTERN = /^\d{4}-\d{2}-\d{2}-\d{6}-(.+)$/u

const ARCHIVED_IMAGE_FILE_PATTERN = /^\d+\.[a-z]+$/u
