import { writeFileSyncImport } from "../../../../scripts/lint/lib/write-file-sync-import.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("write-file-sync-import", writeFileSyncImport, {
  valid: [
    'import { readFileSync } from "node:fs"',
    'import { writeFile } from "node:fs/promises"',
    'import { writeFileSync } from "./other.ts"',
  ],
  invalid: [
    'import { writeFileSync } from "node:fs"',
    'import { writeFileSync as put } from "fs"',
    'import * as fs from "node:fs"',
    'import fs from "node:fs"',
  ].map((code) => ({
    code,
    errors: [{ messageId: "writeFileSyncImport", line: 1 }],
  })),
})
