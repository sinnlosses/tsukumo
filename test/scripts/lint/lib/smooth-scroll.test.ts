import { smoothScroll } from "../../../../scripts/lint/lib/smooth-scroll.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("smooth-scroll", smoothScroll, {
  valid: [
    'const x = "instant"',
    "const x = smoothScrollBehavior()",
    '// "smooth" はコメント',
    "const x = `smooth${y}`",
  ],
  invalid: ['const x = "smooth"', "const x = 'smooth'", "const x = `smooth`"].map((code) => ({
    code,
    errors: [{ messageId: "smoothScroll", line: 1 }],
  })),
})
