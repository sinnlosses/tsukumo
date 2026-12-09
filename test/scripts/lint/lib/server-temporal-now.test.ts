import { serverTemporalNow } from "../../../../scripts/lint/lib/server-temporal-now.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("server-temporal-now", serverTemporalNow, {
  valid: [
    {
      name: "createServerClock の中の矢印関数",
      code: "function createServerClock() {\n  return () => Temporal.Now.instant()\n}",
    },
    {
      name: "timeZoneId の中",
      code: "function timeZoneId() {\n  return Temporal.Now.timeZoneId()\n}",
    },
  ],
  invalid: [
    {
      name: "ほかの関数の中",
      code: "export function todayLocalDateKey() {\n  return Temporal.Now.plainDateISO().toString()\n}",
      line: 2,
    },
    { name: "関数の外", code: "const zone = Temporal.Now.timeZoneId()", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "serverTemporalNow", line }],
  })),
})
