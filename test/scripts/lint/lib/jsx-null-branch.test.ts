import { jsxNullBranch } from "../../../../scripts/lint/lib/jsx-null-branch.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("jsx-null-branch", jsxNullBranch, {
  valid: [
    { name: "両方の枝が部品", code: "const a = <div>{ok ? <b /> : <c />}</div>" },
    { name: "&& で書く", code: "const a = <div>{ok && <b />}</div>" },
    { name: "属性の値の三項", code: "const a = <div title={ok ? 'x' : null} />" },
    { name: "JSX の外の三項", code: "function f() { return ok ? <b /> : null }" },
    { name: "空でない文字列の枝", code: "const a = <div>{ok ? <b /> : 'x'}</div>" },
  ].map((example) => ({ ...example, filename: "x.tsx" })),
  invalid: [
    {
      name: "真の枝が部品で偽の枝が null",
      code: "const a = <div>{ok ? <b /> : null}</div>",
      line: 1,
    },
    { name: "真の枝が null", code: "const a = <div>{ok ? null : <b />}</div>", line: 1 },
    { name: "偽の枝が undefined", code: "const a = <div>{ok ? <b /> : undefined}</div>", line: 1 },
    { name: "真の枝が undefined", code: "const a = <div>{ok ? undefined : <b />}</div>", line: 1 },
    { name: "断片の子", code: "const a = <>{ok ? <b /> : null}</>", line: 1 },
    {
      name: "入れ子の子の行番号",
      code: "const a = (\n  <div>\n    <p>{ok ? <b /> : null}</p>\n  </div>\n)",
      line: 3,
    },
    {
      name: "三項の連鎖の最後が null",
      code: "const a = <div>{ok ? <b /> : other ? <d /> : null}</div>",
      line: 1,
    },
    { name: "&& の中の三項", code: "const a = <div>{ok && (other ? <d /> : null)}</div>", line: 1 },
    { name: "括弧の中の三項", code: "const a = <div>{(ok ? <b /> : null)}</div>", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    filename: "x.tsx",
    errors: [{ messageId: "jsxNullBranch", line }],
  })),
})
