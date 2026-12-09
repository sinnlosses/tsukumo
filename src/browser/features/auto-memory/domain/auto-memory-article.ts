// 記憶1件の本文の欄（記憶の面と記憶の一覧モードの右の欄）に出す形。

import type { AutoMemoryEntry } from "../../../../shared/auto-memory/auto-memory.ts"
import { autoMemoryUpdatedOn } from "./auto-memory-overview.ts"

export type AutoMemoryArticleView = {
  readonly entry: AutoMemoryEntry
  /** `YYYY-MM-DD`。 */
  readonly updatedOn: string
  /** 写しのディレクトリと名前をつないだ、ファイルのパス。 */
  readonly path: string
  /** 本文のリンクが照らす、いまの写しの名前。 */
  readonly knownFileNames: ReadonlySet<string>
  readonly breadcrumb:
    | { readonly kind: "none" }
    | { readonly kind: "some"; readonly previousTitle: string; readonly onBack: () => void }
  /** 本文のリンク。写しに無い名前では何もしない。 */
  readonly onJump: (fileName: string) => void
}

export function autoMemoryArticleOf(
  copy: { readonly directory: string; readonly entries: readonly AutoMemoryEntry[] },
  entry: AutoMemoryEntry,
  timeZone: string,
  links: {
    /** パンくずの「戻る」先。無ければパンくずを出さない。 */
    readonly previousFileName?: string
    readonly onBack: () => void
    readonly onJump: (fileName: string) => void
  },
): AutoMemoryArticleView {
  const knownFileNames = new Set(copy.entries.map((known) => known.fileName))
  const { previousFileName } = links
  return {
    entry,
    updatedOn: autoMemoryUpdatedOn(entry, timeZone),
    path: `${copy.directory}/${entry.fileName}`,
    knownFileNames,
    breadcrumb:
      previousFileName === undefined
        ? { kind: "none" }
        : {
            kind: "some",
            previousTitle:
              copy.entries.find((known) => known.fileName === previousFileName)?.title ??
              previousFileName,
            onBack: links.onBack,
          },
    onJump: (fileName) => {
      if (knownFileNames.has(fileName)) {
        links.onJump(fileName)
      }
    },
  }
}
