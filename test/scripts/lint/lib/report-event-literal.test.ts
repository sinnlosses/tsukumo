import { reportEventLiteral } from "../../../../scripts/lint/lib/report-event-literal.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("report-event-literal", reportEventLiteral, {
  valid: [
    'const e = { kind: "report", body: {} }',
    'const e = { toolUseId: "x", kind: "report" }',
    'const e = { kind: "other", toolUseId: "x" }',
    '// { kind: "report", toolUseId: "x" }',
  ],
  invalid: ['const e = { kind: "report", toolUseId: "x" }'].map((code) => ({
    code,
    errors: [{ messageId: "reportEventLiteral", line: 1 }],
  })),
})
