// ブラウザ側の組み立ての入口と出す名前。Vite の設定・組み立て・読み込みが同じ値を引く。
// Vite の設定ファイルも import するので、node の組み込み以外を読まず純粋に保つ。

type UiTargetFiles = {
  /** `src/browser/` からの入口。 */
  readonly entry: string
  /** 入口が出す名前。チャンクは入口を `./<script>` で import するので、配る URL の名前とそろえる。 */
  readonly script: string
  readonly style: string
  /** リポジトリの根からの出し先。 */
  readonly builtDir: readonly string[]
}

export const UI_TARGET = {
  entry: "main.tsx",
  script: "ui.js",
  style: "main.css",
  builtDir: ["dist", "browser"],
} as const satisfies UiTargetFiles
