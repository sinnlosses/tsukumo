import { procedureFailure } from "../../../../scripts/lint/lib/procedure-failure.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("procedure-failure", procedureFailure, {
  valid: ["p.then(f)", "catchAll()", "p.catchAll(f)", "const a = 1"],
  invalid: [
    { code: "p.catch(() => x)", errors: [{ messageId: "procedureFailure", line: 1 }] },
    { code: "p.then(f)\n  .catch(handler)", errors: [{ messageId: "procedureFailure", line: 2 }] },
    { code: "try {} catch (e) {}", errors: [{ messageId: "procedureFailure", line: 1 }] },
    {
      code: "const a = 1\ntry {} finally {}",
      errors: [{ messageId: "procedureFailure", line: 2 }],
    },
  ],
})
