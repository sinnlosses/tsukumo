import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  upstreamBudgetMeasurements,
  upstreamVocabularyOverLimits,
} from "../../../../scripts/dev/lib/upstream-text-limit.ts"
import { VOCABULARY_LIMITS } from "../../../document/vocabulary-limit.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const BRIEF_LIMIT = VOCABULARY_LIMITS["vendor/tsukumo-plugins/workflow-briefs/implementer-brief.md"]

const tempDir = useTempDir("upstream-text-limit")

function upstreamRootWithBrief(brief: string): string {
  const root = tempDir()
  mkdirSync(join(root, "workflow-briefs"))
  writeFileSync(join(root, "workflow-briefs/implementer-brief.md"), brief)
  return root
}

describe("上流の根の版の文面", () => {
  it("和語の動詞が上限を超えると、上流の根からの相対パスで超過の文面を返す", () => {
    const count = BRIEF_LIMIT.wagoVerb + 1
    const root = upstreamRootWithBrief("手順を確かめる。\n".repeat(count))

    expect(upstreamVocabularyOverLimits(root)).toEqual([
      `workflow-briefs/implementer-brief.md: 和語の動詞が ${count}件（確かめる×${count}）で、上限 ${BRIEF_LIMIT.wagoVerb}件を超えた`,
    ])
  })

  it("implementer-brief.md の字数を上流の根の版で測る", () => {
    const root = upstreamRootWithBrief("あ".repeat(12))

    expect(
      upstreamBudgetMeasurements(root).map(({ name, current }) => ({ name, current })),
    ).toEqual([{ name: "implementer-brief.md", current: 12 }])
  })
})
