// 保存した最終レポートの保存先（ADR 0180）。`<YYYY-MM-DD>/<HHmmss>-<toolUseId>/` に1件ずつ、`report.json` と `images/` を置く。
// 保存先は作業ツリーごとの tsukumo のプロセスが共有するので、見えるか消えたかは1件のディレクトリの rename だけで決める。
// 組み立ての途中と消す途中は一時の名前にし、プロセスが落ちて残った分は起動時の掃除（`sweepStaleTempFiles`）が消す。

import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"

import {
  type ArchivedReportListing,
  type ArchivedReportReading,
  type ArchivedReportRow,
  parseReportArchiveId,
  type ReportArchiveEntry,
  type ReportArchiveId,
} from "../../../shared/session/report-archive.ts"
import { tempPathOf, writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"
import { localDateKey, localPlainDateTimeAt } from "../../adapter/local-time.ts"
import type {
  ReportArchiveImageCopy,
  ReportArchiveWriter,
} from "../core/archive/report-archive-port.ts"
import type { ReportImage } from "../core/image/report-image-shelf.ts"
import { readStoredReport, readStoredReportHead, storedReportText } from "./report-archive-json.ts"
import { readReportImageFile } from "./report-image-file.ts"

const REPORT_FILE_NAME = "report.json"
const IMAGE_DIRECTORY_NAME = "images"

/** どの口も投げない。`list` と `read` は、呼ばれるまでに頼まれた書き込みの結果を必ず含む。 */
export type ReportArchiveStore = ReportArchiveWriter & {
  readonly list: () => Promise<ArchivedReportListing>
  readonly read: (id: ReportArchiveId) => Promise<ArchivedReportReading>
  /** 1件を消し、消せたかを返す。すでに無い1件は消せたと数える。 */
  readonly remove: (id: ReportArchiveId) => Promise<boolean>
  /** 1件に写した画像を引く。`file` は `readReportArchiveImageRoute` を通した名前。 */
  readonly findImage: (id: ReportArchiveId, file: string) => ReportImage | undefined
}

/** プロセスに1つ作る。書けなかった・消せなかった失敗は `reportFailure` へ渡す。 */
export function createReportArchiveStore(options: {
  readonly directory: string
  readonly reportFailure: (error: unknown) => void
}): ReportArchiveStore {
  const { directory, reportFailure } = options
  // 同じ1件の「置く → 置き換える」の順を守る列。
  let writes: Promise<void> = Promise.resolve()

  const enqueue = (write: () => void | Promise<void>): Promise<void> => {
    writes = writes.then(write).catch(reportFailure)
    return writes
  }

  return {
    issueId: (at, toolUseId) => {
      const id = parseReportArchiveId(`${localDateKey(at)}-${localTimeKey(at)}-${toolUseId}`)
      if (id === undefined) {
        reportFailure(new TypeError("保存した1件の ID にできない"))
      }
      return id
    },
    put: (entry, images, replaced) =>
      enqueue(async () => {
        await placeEntry(entryPath(directory, entry.id), entry, images)
        if (replaced !== undefined && replaced !== entry.id) {
          await removeEntry(entryPath(directory, replaced))
        }
      }),
    rewrite: (entry) =>
      enqueue(() => {
        try {
          writeFileAtomic(
            join(entryPath(directory, entry.id), REPORT_FILE_NAME),
            storedReportText(entry),
          )
        } catch (error) {
          // ディレクトリが無いのは利用者が消した1件で、復活させない
          if (!isMissingFileError(error)) {
            throw error
          }
        }
      }),
    list: async () => {
      await writes
      try {
        const names = await directoryNamesIn(directory)
        const dates = names.filter((name) => DATE_DIRECTORY_NAME.test(name))
        // 日ごとに順に読み、同時に開くファイルを1日ぶんに抑える
        const rows = await Array.fromAsync(newestFirst(dates), (date) => rowsOn(directory, date))
        return { kind: "listed", rows: rows.flat() }
      } catch {
        // 保存先を読めないことは `unreadable` として呼んだ側へ返る
        return { kind: "unreadable" }
      }
    },
    read: async (id) => {
      await writes
      const stored = await readReportText(entryPath(directory, id))
      if (stored.kind !== "text") {
        return stored
      }
      const report = readStoredReport(id, stored.text)
      return report === undefined ? { kind: "unreadable" } : { kind: "found", report }
    },
    remove: async (id) => {
      try {
        await removeEntry(entryPath(directory, id))
        return true
      } catch (error) {
        reportFailure(error)
        return false
      }
    },
    findImage: (id, file) => {
      const read = readReportImageFile(join(entryPath(directory, id), IMAGE_DIRECTORY_NAME), file)
      return read.kind === "read" ? read.image : undefined
    },
  }
}

/** 1日ぶんの行。読むあいだに消えた1件は入らない。 */
async function rowsOn(directory: string, date: string): Promise<readonly ArchivedReportRow[]> {
  const ids = (await directoryNamesIn(join(directory, date))).flatMap(
    (name) => parseReportArchiveId(`${date}-${name}`) ?? [],
  )
  const rows = await Promise.all(newestFirst(ids).map((id) => rowOf(directory, id)))
  return rows.flat()
}

async function rowOf(
  directory: string,
  id: ReportArchiveId,
): Promise<readonly ArchivedReportRow[]> {
  const stored = await readReportText(entryPath(directory, id))
  switch (stored.kind) {
    case "text": {
      const head = readStoredReportHead(id, stored.text)
      return [head === undefined ? { kind: "unreadable", id } : { kind: "readable", ...head }]
    }
    case "unreadable":
      return [{ kind: "unreadable", id }]
    case "missing":
      return []
    default:
      return stored satisfies never
  }
}

type ReportText =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "unreadable" }
  | { readonly kind: "missing" }

/** 1件のディレクトリがあるのに `report.json` を読めないときは `unreadable`、ディレクトリごと無いときは `missing`。 */
async function readReportText(path: string): Promise<ReportText> {
  try {
    return { kind: "text", text: await readFile(join(path, REPORT_FILE_NAME), "utf8") }
  } catch {
    // 読めない1件は `unreadable` の行として見せるので、失敗を捨てない
    return { kind: (await isDirectory(path)) ? "unreadable" : "missing" }
  }
}

async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then(
    (stats) => stats.isDirectory(),
    () => false,
  )
}

/** 中のディレクトリの名前。`path` が無ければ空、読めなければ投げる。 */
async function directoryNamesIn(path: string): Promise<readonly string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch (error) {
    if (isMissingFileError(error)) {
      return []
    }
    throw error
  }
}

/** 日時が頭にある名前を、新しい順に並べる。 */
function newestFirst<Name extends string>(names: readonly Name[]): readonly Name[] {
  return names.toSorted().toReversed()
}

const DATE_DIRECTORY_NAME = /^\d{4}-\d{2}-\d{2}$/u

/** 一時の名前で組み立ててから rename で見せる。書けなければ組み立てた分を消して投げ直す。 */
async function placeEntry(
  path: string,
  entry: ReportArchiveEntry,
  images: readonly ReportArchiveImageCopy[],
): Promise<void> {
  const building = tempPathOf(path)
  const imageDirectory = join(building, IMAGE_DIRECTORY_NAME)
  try {
    await mkdir(imageDirectory, { recursive: true })
    await Promise.all(
      images.map(({ file, image }) => writeFile(join(imageDirectory, file), image.content)),
    )
    await writeFile(join(building, REPORT_FILE_NAME), storedReportText(entry))
    // 時計を止めた疑似セッションでは、同じ ID の1件がすでにある
    await removeEntry(path)
    await rename(building, path)
  } catch (error) {
    await rm(building, { recursive: true, force: true })
    throw error
  }
}

/** 一時の名前へ移してから中身を消す。すでに無ければ何もしない。 */
async function removeEntry(path: string): Promise<void> {
  const retired = tempPathOf(path)
  try {
    await rename(path, retired)
  } catch (error) {
    if (isMissingFileError(error)) {
      return
    }
    throw error
  }
  await rm(retired, { recursive: true, force: true })
}

function entryPath(directory: string, id: ReportArchiveId): string {
  return join(directory, id.slice(0, DATE_KEY_LENGTH), id.slice(DATE_KEY_LENGTH + 1))
}

const DATE_KEY_LENGTH = "YYYY-MM-DD".length

/** ローカル時刻の `HHmmss`。 */
function localTimeKey(at: number): string {
  return localPlainDateTimeAt(at)
    .toPlainTime()
    .toString({ smallestUnit: "second" })
    .replaceAll(":", "")
}
