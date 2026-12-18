/* oxlint-disable unicorn/no-null -- RuleTester は fix が無いことを `output: null` で表す */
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
      name: "識別子の条件で真の枝が部品で偽の枝が null は直さない",
      code: "const a = <div>{ok ? <b /> : null}</div>",
      line: 1,
      output: null,
    },
    {
      name: "比較の条件",
      code: "const a = <div>{n > 0 ? <b /> : null}</div>",
      line: 1,
      output: "const a = <div>{n > 0 && <b />}</div>",
    },
    {
      name: "! の条件",
      code: "const a = <div>{!ok ? <b /> : null}</div>",
      line: 1,
      output: "const a = <div>{!ok && <b />}</div>",
    },
    {
      name: "真の枝が null は直さない",
      code: "const a = <div>{n > 0 ? null : <b />}</div>",
      line: 1,
      output: null,
    },
    {
      name: "偽の枝が undefined",
      code: "const a = <div>{n === 1 ? <b /> : undefined}</div>",
      line: 1,
      output: "const a = <div>{n === 1 && <b />}</div>",
    },
    {
      name: "真の枝が undefined",
      code: "const a = <div>{ok ? undefined : <b />}</div>",
      line: 1,
      output: null,
    },
    {
      name: "断片の子",
      code: "const a = <>{n > 0 ? <b /> : null}</>",
      line: 1,
      output: "const a = <>{n > 0 && <b />}</>",
    },
    {
      name: "入れ子の子の行番号",
      code: "const a = (\n  <div>\n    <p>{ok ? <b /> : null}</p>\n  </div>\n)",
      line: 3,
      output: null,
    },
    {
      name: "三項の連鎖の最後が null",
      code: "const a = <div>{ok ? <b /> : other ? <d /> : null}</div>",
      line: 1,
      output: null,
    },
    {
      name: "&& の中の三項",
      code: "const a = <div>{ok && (n < 1 ? <d /> : null)}</div>",
      line: 1,
      output: "const a = <div>{ok && (n < 1 && <d />)}</div>",
    },
    {
      name: "括弧の中の三項",
      code: "const a = <div>{(ok ? <b /> : null)}</div>",
      line: 1,
      output: null,
    },
    {
      name: "比較でない二項の条件は直さない",
      code: "const a = <div>{n + 1 ? <b /> : null}</div>",
      line: 1,
      output: null,
    },
  ].map(({ line, ...example }) => ({
    ...example,
    filename: "x.tsx",
    errors: [{ messageId: "jsxNullBranch", line }],
  })),
})
