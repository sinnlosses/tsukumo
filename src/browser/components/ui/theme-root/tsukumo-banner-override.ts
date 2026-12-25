// `ui/note` の `ask` の種類。Astryx の Banner に疑問の種類が無いので足す。値は `styles/theme.css` のトークンの `var()` だけにする。

import type { ComponentStyleMap } from "@astryxdesign/core/theme"

export const tsukumoBannerOverride = {
  banner: {
    "status:ask": {
      backgroundColor: "color-mix(in srgb, var(--surface), var(--state-ask) 18%)",
      // 見出しの図柄と字の色。見出しの字は Astryx が `--color-text-primary` で塗るので、頭の中だけ差し替える。
      color: "var(--state-ask)",
      "--color-text-primary": "var(--state-ask)",
    },
  },
} satisfies ComponentStyleMap
