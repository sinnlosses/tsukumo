// 自動の記憶の保存先のディレクトリを読む。写しを組む判断は core が持つ。
// 読むのは直下の通常のファイルの `.md` だけで、シンボリックリンクと下のディレクトリは lstat で外す（保存先の外を読ませない）。

import { lstat, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"
import type { AutoMemoryFile } from "../core/auto-memory-entry.ts"
import type { AutoMemoryDirectoryReading } from "../core/auto-memory-read.ts"

const INDEX_FILE_NAME = "MEMORY.md"

/** ディレクトリが無ければ `missing`。読む途中で消えたファイルは飛ばし、ほかの失敗は投げる。 */
export async function readAutoMemoryDirectory(
  directory: string,
): Promise<AutoMemoryDirectoryReading> {
  const listing = await listDirectory(directory)
  if (listing.kind === "missing") {
    return listing
  }
  const files = (
    await Promise.all(
      listing.names
        .filter((name) => name.endsWith(".md"))
        .map((name) => readRegularFile(directory, name)),
    )
  ).flat()
  const index = files.find((file) => file.fileName === INDEX_FILE_NAME)
  return {
    kind: "read",
    ...(index === undefined ? {} : { indexText: index.text }),
    files: files.filter((file) => file !== index),
  }
}

type DirectoryListing =
  | { readonly kind: "missing" }
  | { readonly kind: "listed"; readonly names: readonly string[] }

async function listDirectory(directory: string): Promise<DirectoryListing> {
  try {
    return { kind: "listed", names: await readdir(directory) }
  } catch (error) {
    if (isMissingFileError(error)) {
      return { kind: "missing" }
    }
    throw error
  }
}

/** 通常のファイルなら1件、シンボリックリンク・ディレクトリ・読む途中で消えたファイルなら空。 */
async function readRegularFile(
  directory: string,
  fileName: string,
): Promise<readonly AutoMemoryFile[]> {
  const path = join(directory, fileName)
  try {
    const stats = await lstat(path)
    if (!stats.isFile()) {
      return []
    }
    return [
      {
        fileName,
        text: await readFile(path, "utf8"),
        updatedAtEpochMilliseconds: stats.mtime.getTime(),
      },
    ]
  } catch (error) {
    if (isMissingFileError(error)) {
      return []
    }
    throw error
  }
}
