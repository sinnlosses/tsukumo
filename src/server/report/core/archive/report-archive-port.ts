// 最終レポートの保存先へ書く口の型。どの口も reject せず、失敗の足跡は保存先が残す。

import type {
  ReportArchiveEntry,
  ReportArchiveId,
} from "../../../../shared/session/report-archive.ts"
import type { ReportImage } from "../image/report-image-shelf.ts"

/** 保存する1件に写す画像のバイト列。`file` は `ArchivedReportImage` の `file` と同じ名前。 */
export type ReportArchiveImageCopy = { readonly file: string; readonly image: ReportImage }

export type ReportArchiveWriter = {
  /** 保存した時刻と `toolUseId` から1件の ID を作る。ID に使えない `toolUseId` なら undefined。 */
  readonly issueId: (at: number, toolUseId: string) => ReportArchiveId | undefined
  /** 1件を置き、置けたら `replaced` を消す。置けなければ `replaced` は残る。 */
  readonly put: (
    entry: ReportArchiveEntry,
    images: readonly ReportArchiveImageCopy[],
    replaced?: ReportArchiveId,
  ) => Promise<void>
  /** 置いた1件の、画像のほかの値を置き換える。消された1件は書き直さない。 */
  readonly rewrite: (entry: ReportArchiveEntry) => Promise<void>
}
