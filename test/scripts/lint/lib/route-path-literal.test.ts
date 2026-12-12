import { routePathLiteral } from "../../../../scripts/lint/lib/route-path-literal.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("route-path-literal", routePathLiteral, {
  valid: [
    'const x = "/ws/other"',
    'const x = "/rpc"',
    "// `/ws` はコメント",
    "const x = `/ws/${id}`",
  ],
  invalid: [
    'const x = "/ws"',
    'const x = "/character/"',
    'const x = "/vendor/"',
    "const x = `/ws`",
  ].map((code) => ({
    code,
    errors: [{ messageId: "routePathLiteral", line: 1 }],
  })),
})
