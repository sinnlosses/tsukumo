import { readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { chunk } from "remeda"
import { describe, expect, it } from "vitest"

import { findUnclosedBold, formatUnclosedBold } from "../../scripts/document/closing-bold.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listMarkdownFiles } from "../fixture/markdown-file-list.ts"

// 太字の閉じの直後に空白も約物も無いと、Markdown が太字を閉じない。
// docs/history/ は凍結した記録なので見ない。
// Markdown の構文解析が重く、負荷の高い回に全件を1つの it で読むと時間の上限に近づくので、
// 一定の件数ずつの it に分けて、それぞれが時間の上限を持つようにする。

const FILES_PER_TEST = 40

const paths = [
  ...listMarkdownFiles(join(REPOSITORY_ROOT, "docs")).map((path) =>
    relative(REPOSITORY_ROOT, path),
  ),
  "README.md",
  "AGENTS.md",
]

describe("太字の閉じ", () => {
  it.each(chunk(paths, FILES_PER_TEST).map((group, index) => [index + 1, group] as const))(
    "docs・README.md・AGENTS.md の組 %i に、太字が閉じない行は無い",
    (_index, group) => {
      const violations = group.flatMap((path) =>
        findUnclosedBold(readFileSync(join(REPOSITORY_ROOT, path), "utf8")).map((found) =>
          formatUnclosedBold(path, found),
        ),
      )
      expect(violations).toEqual([])
    },
  )
})
