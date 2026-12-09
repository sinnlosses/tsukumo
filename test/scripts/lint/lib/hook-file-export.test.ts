import { hookFileExport } from "../../../../scripts/lint/lib/hook-file-export.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("hook-file-export", hookFileExport, {
  valid: [
    { name: "関数の宣言", code: "export function useX() {}" },
    { name: "変数の宣言", code: "export const useX = () => 1" },
    { name: "名前の一覧", code: "function useX() {}\nexport { useX }" },
    { name: "別名で公開", code: "function a() {}\nexport { a as useX }" },
    { name: "文字列の公開名", code: 'function a() {}\nexport { a as "useX" }' },
    { name: "use だけの名前", code: "export function use() {}" },
  ],
  invalid: [
    { name: "フックでない関数だけを公開", code: "export function format() {}" },
    { name: "何も公開しない", code: "function useX() {}" },
    { name: "フック名を持たない export default だけ", code: "export default function () {}" },
    { name: "export default の関数がフック名", code: "export default function useX() {}" },
    { name: "use の後が小文字", code: "export const useless = 1" },
    { name: "型だけを公開", code: "export type UseX = number" },
  ].map((example) => ({ ...example, errors: [{ messageId: "hookFileExport", line: 1 }] })),
})
