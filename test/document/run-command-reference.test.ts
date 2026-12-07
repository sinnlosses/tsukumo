import { existsSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  findCommandReferences,
  findMissingCommandReferences,
  formatMissingCommandReference,
} from "../../scripts/document/command-reference.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listMarkdownFiles } from "../fixture/markdown-file-list.ts"

// 調べの記録と ADR の本文は書いた時点のコマンドのまま凍結しているので見ない。
// docs/history/ は listMarkdownFiles が降りない。
const FROZEN_DIRECTORIES = ["docs/research/", "docs/architecture/adr/"]

const packageJsonSchema = z.object({ scripts: z.record(z.string(), z.string()) })

describe("文書が書いている実行コマンド", () => {
  it("docs・README.md・AGENTS.md の pnpm run の名前と node scripts/ のパスは実在する", () => {
    const documentPaths = [
      ...listMarkdownFiles(join(REPOSITORY_ROOT, "docs"))
        .map((path) => relative(REPOSITORY_ROOT, path))
        .filter((path) => !FROZEN_DIRECTORIES.some((directory) => path.startsWith(directory))),
      "README.md",
      "AGENTS.md",
    ]
    const references = documentPaths.flatMap((path) => findCommandReferences(path, read(path)))
    const scriptNames = new Set(
      Object.keys(packageJsonSchema.parse(JSON.parse(read("package.json"))).scripts),
    )
    const missing = findMissingCommandReferences(references, scriptNames, (path) =>
      existsSync(join(REPOSITORY_ROOT, path)),
    )

    expect(references.length).toBeGreaterThan(0)
    expect(missing.map(formatMissingCommandReference)).toEqual([])
  })
})

function read(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), "utf8")
}
