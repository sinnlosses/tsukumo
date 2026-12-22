import { readFileSync } from "node:fs"
import { basename, join, relative } from "node:path"

import { describe, expect, it } from "vitest"

import {
  findSupersededAdrReferences,
  type SupersededAdrReference,
} from "../../scripts/document/superseded-adr-reference.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listMarkdownFiles } from "../fixture/markdown-file-list.ts"

// 生きた文書は docs/ と README.md・AGENTS.md。調べの記録と ADR の本文は経緯なので見ない。
// docs/history/ は listMarkdownFiles が降りない。

const ADR_DIRECTORY = "docs/architecture/adr/"
const UNWATCHED_DIRECTORIES = ["docs/research/", ADR_DIRECTORY]

const markdownPaths = listMarkdownFiles(join(REPOSITORY_ROOT, "docs")).map((path) =>
  relative(REPOSITORY_ROOT, path),
)

describe("置き換え済み・廃止の ADR への参照", () => {
  it("docs・README.md・AGENTS.md が退役した ADR を指すなら、置き換え先も併記している", () => {
    const adrs = markdownPaths
      .filter((path) => path.startsWith(ADR_DIRECTORY) && /^\d{4}-/u.test(basename(path)))
      .map((path) => ({ fileName: basename(path), text: read(path) }))
    const documents = [
      ...markdownPaths.filter(
        (path) => !UNWATCHED_DIRECTORIES.some((directory) => path.startsWith(directory)),
      ),
      "README.md",
      "AGENTS.md",
    ].map((path) => ({ path, text: read(path) }))
    const violations = findSupersededAdrReferences(adrs, documents).map(formatReference)
    expect(
      violations,
      "同じファイルに置き換え先（`ADR MMMM`・`→ MMMM`・ADR か正典のパス）を併記する",
    ).toEqual([])
  })

  it("docs/README.md は ADR を個別に載せず、索引 docs/architecture/adr.md から引く", () => {
    const adrPaths = [...read("docs/README.md").matchAll(/docs\/architecture\/adr\/\d{4}-/gu)]
    expect(adrPaths.map((match) => match[0])).toEqual([])
  })
})

function read(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), "utf8")
}

function formatReference({ path, adr, replacement }: SupersededAdrReference): string {
  return `${path}: ADR ${adr}（${replacement === undefined ? "廃止" : `→ ${replacement}`}）`
}
