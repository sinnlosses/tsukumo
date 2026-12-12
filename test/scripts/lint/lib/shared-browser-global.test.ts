import { sharedBrowserGlobal } from "../../../../scripts/lint/lib/shared-browser-global.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("shared-browser-global", sharedBrowserGlobal, {
  valid: [
    "const o = { window: mapWindowSchema }",
    "const a = c.document",
    "function f(window: W) {\n  return window.utilization\n}",
    "const n = navigator.userAgent",
  ],
  invalid: [
    { code: "export const t = () => document.title", line: 1 },
    { code: "const w = typeof window", line: 1 },
    { code: "localStorage.getItem('a')", line: 1 },
    { code: "window.localStorage.getItem('a')", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "sharedBrowserGlobal", line }],
  })),
})
