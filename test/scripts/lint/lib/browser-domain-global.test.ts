import { browserDomainGlobal } from "../../../../scripts/lint/lib/browser-domain-global.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("browser-domain-global", browserDomainGlobal, {
  valid: [
    "// document.title\nconst a = 'window'\nconst b = c.document",
    "const o = { navigator: 1 }",
    "function f(window: W) {\n  return window.utilization\n}",
  ],
  invalid: [
    { code: "export const x = () => {\n  return document.title\n}", line: 2 },
    { code: "void navigator.clipboard.writeText('a')", line: 1 },
    { code: "const w = typeof window", line: 1 },
    { code: "localStorage.setItem('a', 'b')", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "browserDomainGlobal", line }],
  })),
})
