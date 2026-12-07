// docs/history/mockup/ の見本のうち、どのテキストからも名前を指されない画像を一覧する入口。
// 使い方: node scripts/dev/mockup-unreferenced-image.ts [--exclude <見本の名前>]... [--paths]
// 出力: 参照の無い画像がある項目ごとに <項目>\t<枚数>\t<サイズ>、続けて 合計\t<枚数>\t<サイズ> と
// 存在しない\t<件数>（テキストが名前を出すのに指す先の画像が無いもの）。サイズは MiB の小数1桁。
// --paths は、参照の無い画像のパスだけを1行ずつ出す。
// 画像とテキストの中身は出さない。

import { readFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"

import { queryGit } from "../shared/git-query.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import {
  auditMockupImageReferences,
  isReferenceTextPath,
  type MockupEntryAudit,
} from "./lib/mockup-image-reference.ts"

const { values } = parseArgs({
  strict: true,
  options: {
    exclude: { type: "string", multiple: true },
    paths: { type: "boolean" },
  },
})

const trackedFiles = readTrackedFiles()
const entryAudits = auditMockupImageReferences({
  trackedFiles,
  texts: trackedFiles
    .filter((file) => isReferenceTextPath(file.path))
    .map(({ path }) => ({ path, content: readFileSync(join(REPOSITORY_ROOT, path), "utf8") })),
  excludedEntries: values.exclude ?? [],
})
process.stdout.write(values.paths === true ? formatPaths(entryAudits) : formatSummary(entryAudits))

function readTrackedFiles(): readonly { readonly path: string; readonly bytes: number }[] {
  const output = queryGit(REPOSITORY_ROOT, ["ls-files", "-z", "--format=%(objectsize) %(path)"])
  if (output === undefined) {
    throw new Error("git ls-files が失敗した")
  }
  return output
    .split("\0")
    .filter((record) => record !== "")
    .flatMap((record) => {
      const separator = record.indexOf(" ")
      const size = record.slice(0, separator)
      const path = record.slice(separator + 1)
      // サブモジュールの行は objectsize が - で、ファイルではない。
      if (size === "-") {
        return []
      }
      if (!/^\d+$/u.test(size)) {
        throw new Error(`git ls-files の行からサイズを読めない: ${path}`)
      }
      return [{ path, bytes: Number(size) }]
    })
}

function formatPaths(audits: readonly MockupEntryAudit[]): string {
  return audits
    .flatMap((audit) => audit.unreferencedImages)
    .map((image) => `${image.path}\n`)
    .join("")
}

function formatSummary(audits: readonly MockupEntryAudit[]): string {
  const entryLines = audits
    .filter((audit) => audit.unreferencedImages.length > 0)
    .map((audit) => countLine(audit.entry, audit.unreferencedImages))
  const allImages = audits.flatMap((audit) => audit.unreferencedImages)
  const missingCount = audits.reduce((sum, audit) => sum + audit.missingImageNames.length, 0)
  return [...entryLines, countLine("合計", allImages), `存在しない\t${String(missingCount)}`]
    .map((line) => `${line}\n`)
    .join("")
}

function countLine(label: string, images: readonly { readonly bytes: number }[]): string {
  const bytes = images.reduce((sum, image) => sum + image.bytes, 0)
  return `${label}\t${String(images.length)}\t${(bytes / 1024 / 1024).toFixed(1)}MiB`
}
