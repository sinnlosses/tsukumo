// `ui/button` が使う Button と ToggleButton のテーマの足し。Astryx の 4 つの variant に収まらない「警告」「枠つき」「字のリンク」「畳みの見出し」の意味と、
// `aria-disabled` で押せなくした見た目を足す。色は `styles/theme.css` のトークンの `var()` だけにする（薄さ・カーソル・罫の太さはトークンが無いので直書き）。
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

/** 枠つきの見た目。`button` と `toggle-button` の上書きが、状態ごとの部品を同じ値で読む。 */
const OUTLINE_LOOK = {
  rest: {
    backgroundColor: "transparent",
    border: "1px solid var(--rule-control)",
    backgroundImage: "none",
    color: "var(--ink)",
    fontFamily: "inherit",
    fontSize: "inherit",
    fontWeight: "inherit",
    lineHeight: "inherit",
    whiteSpace: "normal",
    textAlign: "start",
  },
  hover: { backgroundImage: "none", borderColor: "var(--accent)" },
  active: { backgroundImage: "none" },
  pressed: {
    borderColor: "var(--accent)",
    boxShadow: "inset var(--shadow-ring-thin)",
    // Astryx は押された状態に `forced-color-adjust: none` を付ける。
    // 地を透明にしたまま継ぐと、強制カラーの地の上に `--ink` の字が残って読めない。
    forcedColorAdjust: "auto",
  },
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
    "variant:outline": {
      ...OUTLINE_LOOK.rest,
      ":hover": OUTLINE_LOOK.hover,
      ":active": OUTLINE_LOOK.active,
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
  "toggle-button": {
    // `astryx theme build` は、`:is(…)` の中へ入れ子にした状態を落とし、押せないときの hover の除外を `variant:` の鍵にだけ付ける。
    // どちらも平らな鍵で書く。
    base: {
      ':is([data-button-variant="outline"])': OUTLINE_LOOK.rest,
      ':is([data-button-variant="outline"]):hover:where(:not([aria-disabled="true"]))':
        OUTLINE_LOOK.hover,
      ':is([data-button-variant="outline"]):active': OUTLINE_LOOK.active,
      ':is([data-button-variant="outline"][aria-pressed="true"])': OUTLINE_LOOK.pressed,
    },
  },
} satisfies ComponentStyleMap
