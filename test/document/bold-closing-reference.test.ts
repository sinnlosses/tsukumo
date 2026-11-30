import { readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"

import { findUnclosedBold, formatUnclosedBold } from "../../scripts/document/closing-bold.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listMarkdownFiles } from "../fixture/markdown-file-list.ts"

// 太字の閉じの直後に空白も約物も無いと、Markdown が太字を閉じない。
// docs/history/ は凍結した記録なので見ない。

describe("太字の閉じ", () => {
  it("docs・README.md・AGENTS.md に、太字が閉じない行は無い", () => {
    const paths = [
      ...listMarkdownFiles(join(REPOSITORY_ROOT, "docs")).map((path) =>
        relative(REPOSITORY_ROOT, path),
      ),
      "README.md",
      "AGENTS.md",
    ]
    const violations = paths.flatMap((path) =>
      findUnclosedBold(readFileSync(join(REPOSITORY_ROOT, path), "utf8")).map((found) =>
        formatUnclosedBold(path, found),
      ),
    )
    expect(violations).toEqual([])
  })
})
