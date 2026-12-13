// tsukumo が上流（vendor/tsukumo-plugins）の文面に課す語彙と字数の上限を、渡した上流の根の版で測る。

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { entries } from "remeda"

import {
  SUBMODULE_PREFIX,
  vocabularyOverLimitMessages,
} from "../../../test/document/vocabulary-count.ts"
import { VOCABULARY_LIMITS } from "../../../test/document/vocabulary-limit.ts"
import { IMPLEMENTER_BRIEF_LIMIT } from "./addition-budget.ts"
import type { BudgetMeasurement } from "./budget-review.ts"

const IMPLEMENTER_BRIEF_PATH = "workflow-briefs/implementer-brief.md"

export function upstreamVocabularyOverLimits(upstreamRoot: string): readonly string[] {
  return entries(VOCABULARY_LIMITS).flatMap(([relPath, limit]) =>
    relPath.startsWith(SUBMODULE_PREFIX)
      ? vocabularyOverLimitMessages(upstreamRoot, relPath.slice(SUBMODULE_PREFIX.length), limit)
      : [],
  )
}

export function upstreamBudgetMeasurements(upstreamRoot: string): readonly BudgetMeasurement[] {
  const brief = readFileSync(join(upstreamRoot, IMPLEMENTER_BRIEF_PATH), "utf8")
  return [
    {
      name: "implementer-brief.md",
      unit: "字",
      current: [...brief].length,
      limit: IMPLEMENTER_BRIEF_LIMIT,
      constant: "`scripts/dev/lib/addition-budget.ts` の `IMPLEMENTER_BRIEF_LIMIT`",
      details: [],
    },
  ]
}
