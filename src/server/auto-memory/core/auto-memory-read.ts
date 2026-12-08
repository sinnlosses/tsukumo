// 自動の記憶の写しを組む。保存先は cwd から組み立てず、毎回コンテキストの内訳の自動の記憶の行から決める（サーバは状態を持たない）。
// 内訳とディレクトリの読みはポートで受ける。

import type { AutoMemoryReport } from "../../../shared/auto-memory/auto-memory.ts"
import { AUTO_MEMORY_SOURCE, type ContextUsageReport } from "../../../shared/usage/context-usage.ts"
import {
  type AutoMemoryFile,
  autoMemoryEntryOf,
  indexedFileNamesOf,
  orderAutoMemoryEntries,
} from "./auto-memory-entry.ts"

/** 保存先のディレクトリの読み。`MEMORY.md` は `files` に入れず `indexText` にする。 */
export type AutoMemoryDirectoryReading =
  | { readonly kind: "missing" }
  | { readonly kind: "unreadable" }
  | {
      readonly kind: "read"
      readonly indexText?: string
      readonly files: readonly AutoMemoryFile[]
    }

export type AutoMemoryReadPorts = {
  /** いまのセッションの内訳。セッションが繋がるまでは「取れない」を返す。 */
  readonly readContextUsage: () => Promise<ContextUsageReport>
  readonly readAutoMemoryDirectory: (directory: string) => Promise<AutoMemoryDirectoryReading>
}

export async function readAutoMemory(ports: AutoMemoryReadPorts): Promise<AutoMemoryReport> {
  const place = autoMemoryDirectoryOf(await ports.readContextUsage())
  if (place.kind === "unknown") {
    return { kind: "unavailable" }
  }
  if (place.kind === "not-loaded") {
    return { kind: "not-loaded" }
  }
  const reading = await ports.readAutoMemoryDirectory(place.directory)
  switch (reading.kind) {
    case "unreadable":
      return { kind: "unavailable" }
    case "missing":
      return { kind: "ready", directory: place.directory, entries: [] }
    case "read": {
      const indexedFileNames = indexedFileNamesOf(reading.indexText ?? "")
      const indexed = new Set(indexedFileNames)
      const entries = reading.files.map((file) =>
        autoMemoryEntryOf(file, indexed.has(file.fileName)),
      )
      return {
        kind: "ready",
        directory: place.directory,
        entries: orderAutoMemoryEntries(entries, indexedFileNames),
      }
    }
  }
}

type AutoMemoryDirectoryPlace =
  | { readonly kind: "unknown" }
  | { readonly kind: "not-loaded" }
  | { readonly kind: "found"; readonly directory: string }

const INDEX_SUFFIX = "/MEMORY.md"

/** 絶対パスで名前が `MEMORY.md` の行だけを保存先にする。相対の `MEMORY.md` の親を取ると cwd を読んでしまう。 */
function autoMemoryDirectoryOf(report: ContextUsageReport): AutoMemoryDirectoryPlace {
  if (report.kind === "unavailable") {
    return { kind: "unknown" }
  }
  const index = report.usage.memoryFiles.find(
    (item) =>
      item.source === AUTO_MEMORY_SOURCE &&
      item.name.startsWith("/") &&
      item.name.endsWith(INDEX_SUFFIX),
  )
  return index === undefined
    ? { kind: "not-loaded" }
    : { kind: "found", directory: index.name.slice(0, -INDEX_SUFFIX.length) }
}
