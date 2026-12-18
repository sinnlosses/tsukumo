import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { GENERATED_DOCUMENTS, isFresh } from "../../../scripts/document/generated-document.ts"
import { PLAIN_WORD_TABLE_PATHS } from "../../../scripts/document/plain-word-table.ts"
import { REPOSITORY_ROOT } from "../../../scripts/shared/repository-root.ts"

const CRITERIA_PATH = "docs/architecture/display/block-criteria.md"

describe("生成物の登録簿", () => {
  it.each(GENERATED_DOCUMENTS)(
    "$name の書き先は、登録簿から書き直した内容と同じ（直すのは pnpm run format）",
    ({ targets }) => {
      const stale = targets(REPOSITORY_ROOT)
        .filter(({ path, rewrite }) => {
          const text = readText(path)
          return !isFresh(text, rewrite(text))
        })
        .map(({ path }) => path)

      expect(stale).toEqual([])
    },
  )

  it("生成物の書き先が欠けずに載っている", () => {
    expect(GENERATED_DOCUMENTS.map(({ name }) => name)).toEqual([
      "figure-decision-table",
      "feature-edge",
      "plain-word",
      "e2e-scenario-list",
      "document-index",
      "theme-token-name",
      "closing-bold",
      "frozen-count",
      "count-ledger",
      "invisible-character",
      "glossary-status",
    ])
    expect(registeredTargets().map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        CRITERIA_PATH,
        "docs/architecture/server-feature.md",
        "docs/guide/overview.md",
        ...Object.values(PLAIN_WORD_TABLE_PATHS),
        "docs/architecture/testing/e2e-scenario-list.md",
        "docs/architecture/adr.md",
        "src/browser/features/report/renderer/theme-token-name-set.ts",
        "test/architecture/count-ledger/raw-scale-reference.json",
        "test/architecture/count-ledger/margin-declaration.json",
      ]),
    )
  })
})

describe("isFresh", () => {
  it("表のセルの詰め物と区切りの行の `-` の数だけが違う文書は、同じと判定する", () => {
    const bare = ["前", "", "| 名前 | 値 |", "| --- | --- |", "| `a` | 1 |", "", "後"].join("\n")
    const padded = ["前", "", "| 名前 | 値  |", "| ---- | --- |", "| `a`  | 1   |", "", "後"].join(
      "\n",
    )

    expect(isFresh(padded, bare)).toBe(true)
  })

  it("塊の基準の表を手で1セル直した文書は、登録簿の書き直しで古いと判定する", () => {
    const text = readText(CRITERIA_PATH)
    const edited = text.replace("`one-value`", "`single-value`")

    expect(edited).not.toBe(text)
    expect(
      registeredTargets()
        .filter(({ path }) => path === CRITERIA_PATH)
        .map(({ rewrite }) => isFresh(edited, rewrite(edited))),
    ).toContain(false)
  })
})

function registeredTargets() {
  return GENERATED_DOCUMENTS.flatMap(({ targets }) => targets(REPOSITORY_ROOT))
}

function readText(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), "utf8")
}
