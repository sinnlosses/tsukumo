// 部品の CSS が生の `--space-*` を引く宣言と、0 でない margin の宣言を数える。

import type { SourceTable } from "./source-table.ts"

const THEME_CSS = "browser/styles/theme.css"

export function rawScaleReferenceCount(css: string): number {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "")
  return [...withoutComments.matchAll(/(?<![\w-])(-{0,2}[a-z][\w-]*)\s*:\s*([^;{}]+)/g)].filter(
    (match) => /var\(--space-[\w-]+/.test(match[2] ?? ""),
  ).length
}

export function marginDeclarationCount(css: string): number {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "")
  return [...withoutComments.matchAll(/(?<![\w-])margin(?:-[a-z]+)*\s*:\s*([^;{}]+)/g)].filter(
    (match) => (match[1] ?? "").trim() !== "0",
  ).length
}

/** 部品の CSS（`browser/` 配下の `*.css`、theme.css を除く）全体で count の値を足した合計。部品を別のディレクトリへ移しても変わらない。 */
export function browserCssTotal(table: SourceTable, count: (css: string) => number): number {
  return Object.entries(table)
    .filter(
      ([relPath]) =>
        relPath.startsWith("browser/") && relPath.endsWith(".css") && relPath !== THEME_CSS,
    )
    .reduce((sum, [, css]) => sum + count(css), 0)
}
