// 状態のカタログのうち、レポートの記法の場面。族ごとに割った場面を、撮る順に束ねる。

import { NOTATION_A2UI_ENTRIES } from "./catalog-notation-a2ui.ts"
import { NOTATION_CAPTION_ENTRIES } from "./catalog-notation-caption.ts"
import { NOTATION_COMPARE_ENTRIES } from "./catalog-notation-compare.ts"
import { NOTATION_FIGURE_ENTRIES } from "./catalog-notation-figure.ts"
import { NOTATION_OTHER_ENTRIES } from "./catalog-notation-other.ts"
import { NOTATION_SAMPLE_ENTRIES } from "./catalog-notation-sample.ts"
import type { CatalogEntry } from "./catalog-type.ts"

export const NOTATION_ENTRIES: readonly CatalogEntry[] = [
  ...NOTATION_SAMPLE_ENTRIES,
  ...NOTATION_CAPTION_ENTRIES,
  ...NOTATION_A2UI_ENTRIES,
  ...NOTATION_FIGURE_ENTRIES,
  ...NOTATION_COMPARE_ENTRIES,
  ...NOTATION_OTHER_ENTRIES,
]
