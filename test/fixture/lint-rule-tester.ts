import { RuleTester } from "oxlint/plugins-dev"
import { describe, it } from "vitest"

import type { LintRule } from "../../scripts/lint/lib/lint-rule.ts"

/**
 * 規則の拾う形（`invalid`）と拾わない形（`valid`）を、vitest の describe・it で1件ずつ回す。
 * 見本は TS として読む。JSX を含む見本は、その見本の `filename` を `.tsx` にする。
 */
export function testLintRule(name: string, rule: LintRule, cases: RuleTester.TestCases): void {
  RuleTester.describe = describe
  RuleTester.it = it
  new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(name, rule, cases)
}
