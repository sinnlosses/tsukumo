import { floatingThen } from "../../../../scripts/lint/lib/floating-then.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("floating-then", floatingThen, {
  valid: ["void p.then(f, g)", "p.then(f)", "void p.then(f).catch(g)", "void p.catch(g)"],
  invalid: [
    { code: "void p.then(f)", errors: [{ messageId: "floatingThen", line: 1 }] },
    {
      code: "\nvoid a.b(c).then((x) => {\n  x\n})",
      errors: [{ messageId: "floatingThen", line: 2 }],
    },
    { code: "void p.catch(g).then(f)", errors: [{ messageId: "floatingThen", line: 1 }] },
  ],
})
