// `ui/badge` の色の足し。色の値は `styles/theme.css` のトークンの `var()` だけにする。
// `accent`・`emphasis`・`outline-emphasis`・`outline-neutral` は Astryx の Badge に variant が無いので足す。
// Astryx の Badge は高さを決め打ちにした content-box なので、枠は border でなく inset の影で引く（border だと枠線の分だけ高さが伸びる）。
// `gray`（中立）は Astryx の既定の地が暗い紙の上で地に溶け、ほかの状態の塗りの印と並ぶと文字だけに見えるので、罫の色の地にする。

import type { ComponentStyleMap } from "@astryxdesign/core/theme"

export const tsukumoBadgeOverride = {
  badge: {
    "variant:accent": {
      backgroundColor: "var(--surface-accent)",
      color: "var(--accent)",
    },
    "variant:emphasis": {
      backgroundColor: "var(--chart-series-1)",
      color: "var(--ground)",
    },
    "variant:outline-emphasis": {
      backgroundColor: "transparent",
      boxShadow: "inset 0 0 0 1px var(--chart-series-1)",
      color: "var(--chart-series-1)",
    },
    "variant:outline-neutral": {
      backgroundColor: "transparent",
      boxShadow: "inset 0 0 0 1px var(--ink-soft)",
      color: "var(--ink-soft)",
    },
    "variant:gray": {
      backgroundColor: "var(--rule)",
      color: "var(--ink)",
    },
  },
} satisfies ComponentStyleMap
