import { existsSync } from "node:fs"
import { join } from "node:path"

import { countBy, entries } from "remeda"
import { describe, expect, it } from "vitest"

import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { type VocabularyCategory, vocabularyHitsOfFile } from "./vocabulary-count.ts"
import { VOCABULARY_LIMITS } from "./vocabulary-limit.ts"

const CATEGORY_LABELS = {
  rejected: "差し戻しの段階の語",
  wagoVerb: "和語の動詞",
} as const satisfies Record<VocabularyCategory, string>

const SUBMODULE_PREFIX = "vendor/tsukumo-plugins/"

describe("上流の文面の語彙", () => {
  it.each(entries(VOCABULARY_LIMITS))("%s の件数が上限を超えない", (relPath, limit) => {
    expect(
      existsSync(join(REPOSITORY_ROOT, relPath)),
      `VOCABULARY_LIMITS のパス ${relPath} が無い。移したら key を直す`,
    ).toBe(true)

    expect(overLimitMessages(relPath, limit).join("\n")).toBe("")
  })
})

function overLimitMessages(
  relPath: string,
  limit: Readonly<Record<VocabularyCategory, number>>,
): readonly string[] {
  const hits = vocabularyHitsOfFile(relPath)
  const origin = relPath.startsWith(SUBMODULE_PREFIX)
    ? "。submodule（vendor/tsukumo-plugins）の版で、tsukumo の側では書き換えられない"
    : ""
  return entries(CATEGORY_LABELS).flatMap(([category, label]) => {
    const found = hits.filter((hit) => hit.category === category)
    if (found.length <= limit[category]) {
      return []
    }
    const bySpelling = entries(countBy(found, (hit) => hit.spelling))
      .map(([spelling, count]) => `${spelling}×${count}`)
      .join(" ")
    return [
      `${relPath}: ${label}が ${found.length}件（${bySpelling}）で、上限 ${limit[category]}件を超えた${origin}`,
    ]
  })
}
