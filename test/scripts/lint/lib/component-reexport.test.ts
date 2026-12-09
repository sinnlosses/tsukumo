import { componentReexport } from "../../../../scripts/lint/lib/component-reexport.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

const COMPONENT_ENTRY = "src/browser/components/page/conversation/components/foo/foo.tsx"

testLintRule("component-reexport", componentReexport, {
  valid: [
    { name: "hooks/ の中", code: 'export { useFoo } from "./hooks/use-foo.ts"' },
    { name: "domain/ の中", code: 'export type { Foo } from "./domain/foo.ts"' },
    { name: "自分の外", code: 'export { Bar } from "../bar/bar.tsx"' },
    {
      name: "外へ出て別の部品の components/",
      code: 'export { X } from "../bar/components/x/x.tsx"',
    },
    { name: "パッケージ", code: 'export { useState } from "react"' },
    { name: "components/ そのもの", code: 'export * from "./components"' },
    { name: "宣言の export", code: "export function Foo() {}" },
    {
      name: "語幹が親のディレクトリと違う",
      code: 'export { X } from "./components/x/x.tsx"',
      filename: "src/browser/components/page/conversation/components/foo/foo-item.tsx",
    },
    {
      name: "祖父のディレクトリが components でない",
      code: 'export { X } from "./components/x/x.tsx"',
      filename: "src/browser/components/page/conversation/conversation.tsx",
    },
    {
      name: "components/hooks/hooks.tsx",
      code: 'export { X } from "./components/x/x.tsx"',
      filename: "src/browser/components/page/conversation/components/hooks/hooks.tsx",
    },
  ].map((example) => ({ filename: COMPONENT_ENTRY, ...example })),
  invalid: [
    { name: "自分の components/ の中", code: 'export { X } from "./components/x/x.tsx"' },
    { name: "概念のディレクトリの中", code: 'export * from "./panel/panel.tsx"' },
    { name: "型の再エクスポート", code: 'export type { T } from "./stage/stage-model.ts"' },
    { name: "名前空間の再エクスポート", code: 'export * as x from "./components/x/x.tsx"' },
    {
      name: "外へ出て自分に戻る",
      code: 'export { X } from "../foo/components/x/x.tsx"',
    },
  ].map((example) => ({
    ...example,
    filename: COMPONENT_ENTRY,
    errors: [{ messageId: "componentReexport", line: 1 }],
  })),
})
