// 部屋が tsukumo-grid の格子に iframe で埋め込まれた姿を、テストの中で作る口。

import { vi } from "vitest"

/**
 * `window.parent` を自分と別の window（`postMessage` だけを受ける Proxy）に差し替え、格子に届いたメッセージを並べて返す。
 * vitest の happy-dom は iframe の window を作らない。差し替えは it のたびに戻る（vitest の設定の `restoreMocks`）。
 */
export function embedInGrid(): { readonly received: () => readonly unknown[] } {
  const postMessage = vi.fn<(message: unknown, targetOrigin: string) => void>()
  const grid = new Proxy(window, {
    get: (_target, property) => (property === "postMessage" ? postMessage : undefined),
  })
  vi.spyOn(window, "parent", "get").mockReturnValue(grid)
  return { received: () => postMessage.mock.calls.map(([message]) => message) }
}
