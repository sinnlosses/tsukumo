// ビューを利用者の前に出す順。

import type { Host } from "./host.ts"

/** 前に出した結果。`skipped` は、設定が前に出さないことを選んでいるので何もしなかった。 */
export type ViewPresentation =
  | { readonly kind: "presented" }
  | { readonly kind: "skipped" }
  | { readonly kind: "failed"; readonly reason: string }

/**
 * 開いているタブがあればそれを前に出し、無ければ開いて前に出す。
 * `connected` は、いまのサーバに繋がっているページがあるか。
 * 繋がっていないときに `bringViewToFront` を使うと、前のサーバの古いトークンのまま断られているタブが前に出る。
 */
export async function presentView(
  host: Host,
  url: string,
  { connected }: { readonly connected: boolean },
): Promise<ViewPresentation> {
  if (connected && host.bringViewToFront !== undefined) {
    const brought = await host.bringViewToFront(url)
    switch (brought.kind) {
      case "ok":
        return { kind: "presented" }
      case "failed":
        return brought
      case "missing":
        break
    }
  }
  const shown = await host.showView(url)
  if (shown.kind === "failed") {
    return shown
  }
  const front = await shown.bringToFront?.()
  return front?.kind === "failed" ? front : { kind: "presented" }
}
