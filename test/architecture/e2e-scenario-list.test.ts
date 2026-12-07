// test/e2e 直下の E2E のファイルが、「E2E のシナリオの一覧」の源になる冒頭の定型の行を持つかの検査。

import { describe, expect, it } from "vitest"

import { readE2eScenarioFiles } from "../../scripts/document/lib/e2e-scenario-list-repository.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"

describe("E2E のシナリオの一覧", () => {
  it("test/e2e/*.test.ts は、どれも冒頭に流れ・場面・残す理由の定型の行を1組以上持つ", () => {
    const missing = readE2eScenarioFiles(REPOSITORY_ROOT)
      .filter(({ scenarios }) => scenarios.length === 0)
      .map(({ path }) => path)

    expect(missing).toEqual([])
  })
})
