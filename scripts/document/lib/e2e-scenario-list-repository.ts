// `test/e2e/` 直下の E2E のファイルを読み、冒頭の定型の行のシナリオに組む。

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { type E2eScenarioFile, readE2eScenarios } from "../e2e-scenario-list.ts"

const E2E_DIRECTORY = "test/e2e"

/** `root` の `test/e2e/` 直下の `*.test.ts` を、パスの昇順に読む。 */
export function readE2eScenarioFiles(root: string): readonly E2eScenarioFile[] {
  return readdirSync(join(root, E2E_DIRECTORY))
    .filter((fileName) => fileName.endsWith(".test.ts"))
    .toSorted()
    .map((fileName) => {
      const path = `${E2E_DIRECTORY}/${fileName}`
      return { path, scenarios: readE2eScenarios(readFileSync(join(root, path), "utf8")) }
    })
}
