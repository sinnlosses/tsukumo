// 最終レポートを紙にするときの規則と色。書き出した文書の印刷と会話の画面の印刷が、同じ定数から組む。

import { REPORT_EXPORT_LIGHT_TOKEN_VALUES } from "./report-export-token.ts"

/**
 * 影・欄外注の影・拡大の札を落とし、見出しの直後と図・表・コードの途中で改ページしない規則。`@media print` の中に置く。
 * scope は選択子の各項に前置きする。`:is()` で束ねると最も強い引数の詳細度になり、勝ち負けが変わる。
 * 落とす宣言は、読み込み順で後ろに来る画面の CSS に勝つよう `!important` を付ける。
 */
export function reportPrintRules(scope: string): string {
  return [
    `${scope} { --shadow-raised: none !important; }`,
    ...PRINT_RULES.map(
      ([selectors, declarations]) =>
        `${selectors.map((selector) => `${scope} ${selector}`).join(",\n")} { ${declarations} }`,
    ),
  ].join("\n")
}

/**
 * 明るい紙の色。選択子を持たない宣言の並び。
 * 会話の画面は `:root` の style 属性に差した色（パックの `--accent`・歯車の色）に勝つよう `important` で受ける。
 */
export function reportPrintLightTokens(priority: "normal" | "important"): string {
  const suffix = priority === "important" ? " !important" : ""
  return [["color-scheme", "light"] as const, ...REPORT_EXPORT_LIGHT_TOKEN_VALUES]
    .map(([name, value]) => `${name}: ${value}${suffix};`)
    .join("\n")
}

// 写しの部品の class は CSS Modules が焼いた名前（`_report-gutter-note_<hash>`）なので、`[class*=…]` で指す。
const PRINT_RULES = [
  [['[class*="report-gutter-note"]::after'], "box-shadow: none !important;"],
  [
    [
      "[data-figure-shrunk]::before",
      "[data-figure-shrunk]::after",
      '[class*="report-image-zoom"]:has(img[data-figure-shrunk])::before',
      '[class*="report-image-zoom"]:has(img[data-figure-shrunk])::after',
      '[data-zoom-badge] [class*="report-image-zoom"]::before',
      '[data-zoom-badge] [class*="report-image-zoom"]::after',
    ],
    "content: none !important; display: none !important;",
  ],
  // 札のために空けた帯と、帯に高さをそろえた「出せない」の札・注記の並びの余白も落とす。
  [
    [
      "[data-figure-shrunk]",
      '[class*="report-image-zoom"]:has(img[data-figure-shrunk])',
      '[data-zoom-badge] [class*="report-image-zoom"]',
      '[class*="shots-thumb"]:has(> [role="img"])',
      // 横に並べたセルの注記の余白は、題の行との間隔なので残す。
      '[class*="report-image-notes"]:has(img[data-figure-shrunk]) > [class*="report-image-note-list"]:not([class*="report-block-row-cell"] *)',
    ],
    "padding-block-start: 0 !important;",
  ],
  [["h2", "h3", "h4"], "break-after: avoid;"],
  [["figure", "table", "pre", ".report-image-missing"], "break-inside: avoid;"],
] as const satisfies readonly (readonly [readonly string[], string])[]
