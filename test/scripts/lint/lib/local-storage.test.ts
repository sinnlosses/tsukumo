import { localStorageAccess } from "../../../../scripts/lint/lib/local-storage.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("local-storage", localStorageAccess, {
  valid: [
    "const o = { localStorage: 1 }",
    "const a = b.localStorage",
    "// localStorage.getItem('a')\nconst a = 'localStorage'",
    "function f(localStorage: S) {\n  return localStorage.getItem('a')\n}",
    "const w = window.sessionStorage",
  ],
  invalid: [
    { code: "localStorage.setItem('a', 'b')", line: 1 },
    { code: "const x = () => {\n  return localStorage.getItem('a')\n}", line: 2 },
    { code: "window.localStorage.getItem('a')", line: 1 },
    { code: "globalThis.localStorage.clear()", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "localStorage", line }],
  })),
})
