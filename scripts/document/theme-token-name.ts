// `theme.css` に定義があるトークンの名前から、名前の一覧のモジュールの全文を組む。

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { unique } from "remeda"

const THEME_PATH = "src/browser/styles/theme.css"
const TOKEN_NAME_SET_PATH = "src/browser/features/report/renderer/theme-token-name-set.ts"
const TOKEN_DEFINITION = /^\s*--([a-zA-Z0-9-]+):/gm

export function themeTokenNameTargets(
  root: string,
): readonly { readonly path: string; readonly rewrite: (text: string) => string }[] {
  const source = tokenNameSetSource(readTokenNames(readFileSync(join(root, THEME_PATH), "utf8")))
  return [{ path: TOKEN_NAME_SET_PATH, rewrite: () => source }]
}

function readTokenNames(css: string): readonly string[] {
  return unique([...css.matchAll(TOKEN_DEFINITION)].flatMap(([, name]) => name ?? [])).toSorted()
}

function tokenNameSetSource(names: readonly string[]): string {
  return [
    "// `src/browser/styles/theme.css` に定義があるトークンの名前（`--` を除く）。",
    "// 生成物。手で編集しない（`pnpm run format` が `theme.css` から書き直す）。",
    "",
    "export const THEME_TOKEN_NAMES: ReadonlySet<string> = new Set([",
    ...names.map((name) => `  ${JSON.stringify(name)},`),
    "])",
    "",
  ].join("\n")
}
