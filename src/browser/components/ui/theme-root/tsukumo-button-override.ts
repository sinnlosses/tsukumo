// `ui/button` が使う Button のテーマの足し。Astryx の 4 つの variant に収まらない「警告」「字のリンク」「畳みの見出し」の意味と、
// `aria-disabled` で押せなくした見た目を足す。色は `styles/theme.css` のトークンの `var()` だけにする（薄さとカーソルはトークンが無いので直書き）。
// 高さ・余白・幅は variant が持たず、呼び出し側の `className` が渡す。

import type { ComponentStyleMap } from "@astryxdesign/core/theme"

/** 地も枠も持たない variant の共通部分。Astryx の hover と押したときの重ね塗り（`background-image`）も打ち消す。 */
const PLAIN_FACE = {
  backgroundColor: "transparent",
  border: "none",
  backgroundImage: "none",
  ":hover": { backgroundImage: "none" },
  ":active": { backgroundImage: "none" },
} as const

export const tsukumoButtonOverride = {
  button: {
    base: {
      ':is([aria-disabled="true"])': {
        opacity: "0.5",
        cursor: "not-allowed",
      },
    },
    "variant:warning": {
      backgroundColor: "color-mix(in srgb, var(--surface), var(--state-warn) 13%)",
      color: "var(--state-warn)",
    },
    "variant:text-link": {
      ...PLAIN_FACE,
      color: "var(--accent)",
      fontFamily: "inherit",
      fontSize: "inherit",
      fontWeight: "inherit",
      lineHeight: "inherit",
      whiteSpace: "normal",
      ":hover": { ...PLAIN_FACE[":hover"], textDecoration: "underline" },
    },
    "variant:fold-head": {
      ...PLAIN_FACE,
      color: "var(--ink-soft)",
      fontFamily: "inherit",
      fontSize: "var(--font-label)",
      fontWeight: "600",
      letterSpacing: "0.02em",
      lineHeight: "1.3",
      justifyContent: "flex-start",
      textAlign: "start",
      ":hover": {
        ...PLAIN_FACE[":hover"],
        backgroundColor: "var(--surface-raised)",
        color: "var(--ink)",
      },
    },
  },
} satisfies ComponentStyleMap
