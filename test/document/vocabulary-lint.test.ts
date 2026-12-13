import { existsSync } from "node:fs"
import { join } from "node:path"

import { entries } from "remeda"
import { describe, expect, it } from "vitest"

import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { vocabularyOverLimitMessages } from "./vocabulary-count.ts"
import { VOCABULARY_LIMITS } from "./vocabulary-limit.ts"

describe("上流の文面の語彙", () => {
  it.each(entries(VOCABULARY_LIMITS))("%s の件数が上限を超えない", (relPath, limit) => {
    expect(
      existsSync(join(REPOSITORY_ROOT, relPath)),
      `VOCABULARY_LIMITS のパス ${relPath} が無い。移したら key を直す`,
    ).toBe(true)

    expect(vocabularyOverLimitMessages(REPOSITORY_ROOT, relPath, limit).join("\n")).toBe("")
  })
})
