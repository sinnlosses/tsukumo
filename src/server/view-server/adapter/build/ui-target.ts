// ブラウザ側を組み立てる対象の表。Vite の設定・組み立て・読み込みが同じ表から名前と出し先を引く。
// Vite の設定ファイルも import するので、node の組み込み以外を読まず純粋に保つ。

export type UiTarget = "room" | "hub"

type UiTargetFiles = {
  /** `src/browser/` からの入口。 */
  readonly entry: string
  /** 入口が出す名前。チャンクは入口を `./<script>` で import するので、配る URL の名前とそろえる。 */
  readonly script: string
  readonly style: string
  /** リポジトリの根からの出し先。 */
  readonly builtDir: readonly string[]
}

export const UI_TARGETS = {
  room: { entry: "main.tsx", script: "ui.js", style: "main.css", builtDir: ["dist", "browser"] },
  hub: { entry: "hub.tsx", script: "hub.js", style: "hub.css", builtDir: ["dist", "hub"] },
} as const satisfies Record<UiTarget, UiTargetFiles>

const HUB_MODE = "hub"

/** Vite の mode から対象を引く。`hub` 以外（組み立ての既定 `production`・開発サーバの `development`）は部屋。 */
export function uiTargetOfMode(mode: string): UiTarget {
  return mode === HUB_MODE ? "hub" : "room"
}

/** `vite build` に足す mode の引数。部屋は足さず、既定の mode のまま組む。 */
export function viteModeArguments(target: UiTarget): readonly string[] {
  return target === "hub" ? ["--mode", HUB_MODE] : []
}
