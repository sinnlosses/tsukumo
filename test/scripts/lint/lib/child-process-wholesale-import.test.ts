import { childProcessWholesaleImport } from "../../../../scripts/lint/lib/child-process-wholesale-import.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("child-process-wholesale-import", childProcessWholesaleImport, {
  valid: [
    'import { execFile } from "node:child_process"',
    'import { spawn as run } from "child_process"',
    'import * as path from "node:path"',
  ],
  invalid: [
    'import * as cp from "node:child_process"',
    'import cp from "node:child_process"',
    'import cp from "child_process"',
  ].map((code) => ({
    code,
    errors: [{ messageId: "childProcessWholesaleImport", line: 1 }],
  })),
})
