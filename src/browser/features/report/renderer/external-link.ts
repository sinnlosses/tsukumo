// レポートの中の、文書の外を指すリンクの扱い。押しても tsukumo のタブを置き換えず、新しいタブで開く。

import type { JSX } from "react"

/** `href` に入れてよいスキーム。 */
export const REPORT_LINK_SCHEMES = ["http", "https", "mailto"] as const satisfies readonly string[]

/** 開いた先のタブは元のタブを `window.opener` で触れず、元の URL も `Referer` で受け取らない。 */
export const EXTERNAL_LINK_ATTRIBUTES = {
  target: "_blank",
  rel: "noopener noreferrer",
} as const satisfies Pick<JSX.IntrinsicElements["a"], "target" | "rel">
