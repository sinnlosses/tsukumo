/* oxlint-disable unicorn/no-null -- RuleTester は fix が無いことを `output: null` で表す */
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
      output: "export function a() {}\n\nfunction b() {}\n",
    },
    {
      name: "非公開のアロー関数のあとに export の async のアロー関数",
      code: "const b = () => 1\nexport const a = async (x: number) => x\n",
      lines: [2],
      output: null,
    },
    {
      name: "非公開の関数式のあとに export のアロー関数",
      code: "const b = function () {}\nexport const a = (x) => x\n",
      lines: [2],
      output: null,
    },
    {
      name: "非公開のアロー関数のあとに export default function",
      code: "const b = () => 1\nexport default function () {}\n",
      lines: [2],
      output: null,
    },
    {
      name: "末尾の export { f } が指す宣言が非公開の関数より後ろ",
      code: "function g() {}\nfunction f() {}\nexport { f }\n",
      lines: [2],
      output: null,
    },
    {
      name: "型注釈つきの const の関数式",
      code: "const a: () => number = function () { return 1 }\nexport const b = () => 1\n",
      lines: [2],
      output: null,
    },
    {
      name: "括弧で包んだ const のアロー関数",
      code: "const f = (() => 1)\nexport const g = () => 1\n",
      lines: [2],
      output: null,
    },
    {
      name: "前の非公開が2つでも export の関数1つにつき1件",
      code: "function b() {}\nfunction c() {}\nexport function a() {}\n",
      lines: [3],
      output: "export function a() {}\n\nfunction b() {}\nfunction c() {}\n",
    },
    {
      name: "非公開より後ろの export の関数ごとに1件",
      code: "function b() {}\nexport function a() {}\nexport const c = () => 1\n",
      lines: [2, 3],
      output: "export function a() {}\n\nfunction b() {}\nexport const c = () => 1\n",
    },
    {
      name: "JSDoc と行コメントごと、先頭のコメントごと非公開の前へ移す",
      code: "import x from 'x'\n\n// 非公開\nfunction b() {}\n\n/** 公開 */\n// 続き\nexport function a() {}\n",
      lines: [8],
      output:
        "import x from 'x'\n\n/** 公開 */\n// 続き\nexport function a() {}\n\n// 非公開\nfunction b() {}\n\n",
    },
    {
      name: "export が連続するときは1回の直しで先頭の1つだけ動く",
      code: "function b() {}\nexport function a() {}\nexport function c() {}\n",
      lines: [2, 3],
      output: "export function a() {}\n\nfunction b() {}\nexport function c() {}\n",
    },
    {
      name: "オーバーロードのある宣言は直さない",
      code: "function b() {}\nexport function a(x: number): void\nexport function a(x: string): void\nexport function a(x: unknown) {}\n",
      lines: [4],
      output: null,
    },
    {
      name: "ディレクティブのコメントが付く宣言は直さない",
      code: "function b() {}\n// oxlint-disable-next-line no-unused-vars\nexport function a() {}\n",
      lines: [3],
      output: null,
    },
  ].map(({ lines, ...example }) => ({
    ...example,
    errors: lines.map((line) => ({ messageId: "functionOrder", line })),
  })),
})
