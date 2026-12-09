import { explicitUndefined } from "../../../../scripts/lint/lib/explicit-undefined.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("explicit-undefined", explicitUndefined, {
  valid: [
    { name: "?: のプロパティ", code: "type Shape = {\n  readonly optional?: string\n}" },
    {
      name: "入れ子の undefined",
      code: "type Shape = {\n  readonly nested: Record<string, string | undefined>\n}",
    },
    { name: "戻り値", code: "function f(): string | undefined {\n  return undefined\n}" },
    { name: "変数", code: "const local: string | undefined = undefined" },
    { name: "型別名", code: "type Maybe = string | undefined" },
    {
      name: "後ろに必須の引数が続く引数",
      code: "function f(keptParam: string | undefined, required: string): void {}",
    },
    { name: "?: の引数", code: "function f(tail?: number): void {}" },
    { name: "rest の引数", code: "function f(...rest: string[]): void {}" },
    { name: "型引数", code: "const state = useState<string | undefined>(undefined)" },
    {
      name: "後ろに必須の引数が続く引数プロパティ",
      code: "class Holder {\n  constructor(private readonly kept: string | undefined, public required: string) {}\n}",
    },
  ],
  invalid: [
    {
      name: "プロパティ",
      code: "type Shape = {\n  readonly flagged: string | undefined\n}",
      lines: [2],
    },
    {
      name: "?: のプロパティに重ねる",
      code: "type Shape = {\n  readonly alsoFlagged?: string | undefined\n}",
      lines: [2],
    },
    {
      name: "括弧つきの合併",
      code: "type Shape = {\n  readonly parenthesized: (string | number) | (undefined)\n}",
      lines: [2],
    },
    {
      name: "クラスのフィールド",
      code: "class Holder {\n  private field: number | undefined\n}",
      lines: [2],
    },
    {
      name: "引数だけを拾い、戻り値と変数は拾わない",
      code: "function f(flaggedParam: string | undefined): string | undefined {\n  const local: string | undefined = flaggedParam\n  return local\n}",
      lines: [1],
    },
    {
      name: "既定値の引数を拾い、後ろに必須が続く引数は拾わない",
      code: "function f(keptParam: string | undefined, required: string, defaulted: number | undefined = undefined): void {}",
      lines: [1],
    },
    {
      name: "後ろが ?: と rest の矢印関数の引数",
      code: "const f = (arrowParam: string | undefined, tail?: number, ...rest: string[]) => [arrowParam, tail, rest]",
      lines: [1],
    },
    {
      name: "後ろの | undefined の引数と一緒に ?: にできる",
      code: "function f(chained: string | undefined, next: number | undefined): void {}",
      lines: [1, 1],
    },
    { name: "末尾の引数", code: "function f(next: number | undefined): void {}", lines: [1] },
    {
      name: "関数型の引数",
      code: "type Callback = (typedParam: number | undefined) => void",
      lines: [1],
    },
    {
      name: "?: の引数に重ねる",
      code: "function f(tail?: string | undefined): void {}",
      lines: [1],
    },
    {
      name: "分割代入の引数",
      code: "function f({ a }: { a: string } | undefined): void {}",
      lines: [1],
    },
    {
      name: "メソッドの型の引数",
      code: "interface Api {\n  run(input: string | undefined): void\n}",
      lines: [2],
    },
    {
      name: "末尾の引数プロパティ",
      code: "class Holder {\n  constructor(public required: string, private tail: string | undefined) {}\n}",
      lines: [2],
    },
  ].map(({ lines, ...example }) => ({
    ...example,
    errors: lines.map((line) => ({ messageId: "explicitUndefined", line })),
  })),
})
