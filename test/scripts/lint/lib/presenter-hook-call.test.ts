import { presenterHookCall } from "../../../../scripts/lint/lib/presenter-hook-call.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("presenter-hook-call", presenterHookCall, {
  valid: [
    { name: "use の後が小文字", code: "useless()" },
    { name: "user で始まる", code: "user()" },
    { name: "フックでない呼び出し", code: "formatLabel(x)" },
    { name: "メソッドの呼び出し", code: "a.useX()" },
  ],
  invalid: [
    { name: "フックの呼び出し", code: "const [a] = useState(0)", line: 1 },
    { name: "use だけの名前", code: "use(promise)", line: 1 },
    {
      name: "部品の中の呼び出し",
      code: "function A() {\n  const x = useX()\n  return x\n}",
      line: 2,
    },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "presenterHookCall", line }],
  })),
})
