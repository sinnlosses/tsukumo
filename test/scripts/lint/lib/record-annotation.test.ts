import { recordAnnotation } from "../../../../scripts/lint/lib/record-annotation.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("record-annotation", recordAnnotation, {
  valid: [
    { name: "キーが string", code: "const a: Record<string, number> = {}" },
    { name: "キーが number", code: "const a: Record<number, string> = {}" },
    { name: "キーが string と number の合併", code: "const a: Record<string | number, V> = {}" },
    { name: "値が ReadonlySet", code: "const a: Record<Kind, ReadonlySet<string>> = {}" },
    { name: "値が ReadonlyArray", code: "const a: Record<Kind, ReadonlyArray<string>> = {}" },
    { name: "値が ReadonlyMap", code: "const a: Record<Kind, ReadonlyMap<string, V>> = {}" },
    { name: "値が readonly の配列", code: "const a: Record<Kind, readonly string[]> = {}" },
    {
      name: "包んだ Record の値が読み取り専用の入れ物",
      code: "const a: Readonly<Partial<Record<Kind, ReadonlySet<string>>>> = {}",
    },
    { name: "satisfies で書く", code: "const a = {} satisfies Record<Kind, number>" },
    { name: "Record でない型", code: "const a: Map<Kind, number> = new Map()" },
    { name: "let", code: "let a: Record<Kind, number> = {}" },
    { name: "declare const", code: "declare const a: Record<Kind, number>" },
    { name: "文字列の中", code: 'const a = "const x: Record<Kind, V> = {}"' },
    { name: "コメントの中", code: "// const a: Record<Kind, number> = {}\nconst b = 1" },
    { name: "引数の型注釈", code: "function f(a: Record<Kind, number>) {}" },
    { name: "戻り値の型注釈", code: "function f(): Record<Kind, number> {\n  return {}\n}" },
  ],
  invalid: [
    { name: "キーが型名", code: "const a: Record<Kind, number> = {}", line: 1 },
    { name: "キーが文字列リテラルの合併", code: 'const a: Record<"x" | "y", V> = {}', line: 1 },
    { name: "Readonly で包む", code: "const a: Readonly<Record<Kind, V>> = {}", line: 1 },
    { name: "Partial で包む", code: "const a: Partial<Record<Kind, V>> = {}", line: 1 },
    {
      name: "Readonly と Partial で二重に包む",
      code: "const a: Readonly<Partial<Record<Kind, V>>> = {}",
      line: 1,
    },
    { name: "export const", code: "export const a: Record<Kind, V> = {}", line: 1 },
    {
      name: "関数の中の const",
      code: "function f() {\n  const a: Record<Kind, V> = {}\n  return a\n}",
      line: 2,
    },
    { name: "行をまたぐ型注釈", code: "const a: Record<\n  Kind,\n  V\n> = {}", line: 1 },
    { name: "2つ目の宣言子", code: "const a = 1,\n  b: Record<Kind, V> = {}", line: 2 },
    { name: "キーに型引数を持つ", code: "const a: Record<Foo<X>, V> = {}", line: 1 },
    { name: "string で始まる合併のキー", code: "const a: Record<string | Kind, V> = {}", line: 1 },
    {
      name: "値が readonly の配列と undefined の合併",
      code: "const a: Record<Kind, readonly string[] | undefined> = {}",
      line: 1,
    },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "recordAnnotation", line }],
  })),
})
