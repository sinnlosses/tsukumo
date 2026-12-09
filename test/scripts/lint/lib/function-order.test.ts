import { functionOrder } from "../../../../scripts/lint/lib/function-order.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("function-order", functionOrder, {
  valid: [
    {
      name: "export の関数宣言のあとに非公開の関数宣言",
      code: "export function a() {}\nfunction b() {}\n",
    },
    {
      name: "export default function の前に非公開が無い",
      code: "export default function () {}\nfunction b() {}\n",
    },
    {
      name: "末尾の export { f } が指す宣言が先",
      code: "function f() {}\nfunction g() {}\nexport { f }\n",
    },
    {
      name: "字下げのある関数・メソッド・包んだ関数・関数でない const・コメント",
      code: [
        "export function a() {",
        "  function inner() {}",
        "}",
        "class K {",
        "  method() {}",
        "}",
        "const wrapped = memo(function Wrapped() {})",
        "const value = 1",
        "// function commented() {}",
        "export const b = () => 1",
        "",
      ].join("\n"),
    },
    {
      name: "括弧で包んだ関数でない値",
      code: "const a = (1 + 2)\nexport function b() {}\n",
    },
    {
      name: "テンプレート文字列の中の関数宣言",
      code: "const text = `\nfunction hidden() {}\n`\nexport function b() {}\n",
    },
    { name: "let の関数", code: "let b = () => 1\nexport function a() {}\n" },
    { name: "本体の無い関数の宣言", code: "declare function b(): void\nexport function a() {}\n" },
    { name: "export default の式", code: "function b() {}\nexport default () => 1\n" },
    { name: "非公開だけ", code: "function a() {}\nfunction b() {}\n" },
    { name: "関数が無いファイル", code: "export const X = 1\n" },
  ],
  invalid: [
    {
      name: "非公開の関数宣言のあとに export の関数宣言",
      code: "function b() {}\nexport function a() {}\n",
      lines: [2],
    },
    {
      name: "非公開のアロー関数のあとに export の async のアロー関数",
      code: "const b = () => 1\nexport const a = async (x: number) => x\n",
      lines: [2],
    },
    {
      name: "非公開の関数式のあとに export のアロー関数",
      code: "const b = function () {}\nexport const a = (x) => x\n",
      lines: [2],
    },
    {
      name: "非公開のアロー関数のあとに export default function",
      code: "const b = () => 1\nexport default function () {}\n",
      lines: [2],
    },
    {
      name: "末尾の export { f } が指す宣言が非公開の関数より後ろ",
      code: "function g() {}\nfunction f() {}\nexport { f }\n",
      lines: [2],
    },
    {
      name: "型注釈つきの const の関数式",
      code: "const a: () => number = function () { return 1 }\nexport const b = () => 1\n",
      lines: [2],
    },
    {
      name: "括弧で包んだ const のアロー関数",
      code: "const f = (() => 1)\nexport const g = () => 1\n",
      lines: [2],
    },
    {
      name: "前の非公開が2つでも export の関数1つにつき1件",
      code: "function b() {}\nfunction c() {}\nexport function a() {}\n",
      lines: [3],
    },
    {
      name: "非公開より後ろの export の関数ごとに1件",
      code: "function b() {}\nexport function a() {}\nexport const c = () => 1\n",
      lines: [2, 3],
    },
  ].map(({ lines, ...example }) => ({
    ...example,
    errors: lines.map((line) => ({ messageId: "functionOrder", line })),
  })),
})
