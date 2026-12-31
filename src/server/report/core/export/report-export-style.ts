// 書き出した文書の基礎の見た目。明暗（`prefers-color-scheme`）・印刷・640px 以下の色と余白を持つ。
// 画面の CSS を集めたものはこの後ろに足されるので、ここは表紙の帯と紙の枠と色のトークンだけを決める。

import { reportPrintLightTokens, reportPrintRules } from "../../../../shared/report/print-rule.ts"

// 書き出しの等幅は Menlo に固定する。日本語の文書では Chromium が monospace の太字を等幅でない書体に解決するため。
// 集めた CSS の後ろに置くので、画面の --font-mono より優先する。`@media` で囲まない（明暗と印刷のどちらにも効かせる）。
export const REPORT_EXPORT_FONT_TOKENS = `
:root {
  --font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;
}
`

// Chart の2枚の画（明るい側・暗い側）は、暗い環境の画面だけ暗い側を見せ、ほかは（印刷を含め）明るい側を見せる。
export const REPORT_EXPORT_STYLE = `
:root {
  color-scheme: light dark;
  --ink-soft: color-mix(in srgb, var(--ink) 74%, transparent);
  --ink-quiet: color-mix(in srgb, var(--ink) 56%, transparent);
  --rule: color-mix(in srgb, var(--ink) 14%, transparent);
  --rule-soft: color-mix(in srgb, var(--ink) 8%, transparent);
  --ok-soft: color-mix(in srgb, var(--ok) 12%, transparent);
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #17151d;
    --paper: #221f2b;
    --ink: #e8e3ea;
    --accent: #f2b0a0;
    --ok: #7fd6a0;
  }
}
* { box-sizing: border-box; }
html { background: var(--page); }
body {
  margin: 0;
  color: var(--ink);
  font: 15px/1.75 system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif;
}
main {
  max-width: 760px;
  margin: 40px auto 64px;
  padding: 40px 48px 48px;
  background: var(--paper);
  border-radius: 12px;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.06), 0 8px 28px rgb(0 0 0 / 0.06);
}
img { max-width: 100%; height: auto; }
pre { overflow-x: auto; }
.masthead { display: grid; gap: 6px; padding-bottom: 20px; margin-bottom: 24px; border-bottom: 1px solid var(--rule); }
.kicker { display: flex; gap: 10px; align-items: center; font-size: 12px; color: var(--ink-quiet); letter-spacing: 0.04em; }
.kicker .id { font-family: var(--font-mono); color: var(--accent); }
.kicker .outcome { display: inline-flex; gap: 4px; align-items: center; padding: 0 8px; border-radius: 999px; background: var(--ok-soft); color: var(--ok); font-weight: 600; }
.masthead h1 { margin: 0; font-size: 22px; line-height: 1.45; letter-spacing: 0.01em; }
.meta { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 12.5px; color: var(--ink-quiet); }
.meta div { display: inline; }
.meta dt { display: inline; }
.meta dt::after { content: " "; }
.meta dd { display: inline; margin: 0; color: var(--ink-soft); }
.export-missing-image { color: var(--ink-quiet); font-size: 12.5px; }
details > summary { cursor: pointer; list-style: none; }
details > summary::-webkit-details-marker { display: none; }
.report-export-chart-dark { display: none !important; }
@media screen and (prefers-color-scheme: dark) {
  .report-export-chart-light { display: none !important; }
  .report-export-chart-dark { display: revert !important; }
}
.report-export-zoom-toggle { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; pointer-events: none; }
.report-export-zoom-toggle + * { position: relative; }
.report-export-zoom { position: absolute; inset: 0; z-index: 1; cursor: zoom-in; }
.report-export-zoom-toggle:focus-visible + * { outline: 2px solid var(--accent); outline-offset: 2px; }
.report-export-zoom-toggle:checked + * {
  position: fixed !important;
  inset: 0 !important;
  z-index: 1000;
  display: flex !important;
  align-items: center;
  justify-content: center;
  width: auto !important;
  max-width: none !important;
  height: auto !important;
  max-height: none !important;
  margin: 0 !important;
  padding: 24px !important;
  border: none !important;
  border-radius: 0 !important;
  background: var(--paper) !important;
  overflow: auto;
}
.report-export-zoom-toggle:checked + * .report-export-zoom { position: fixed; cursor: zoom-out; }
.report-export-zoom-toggle:checked + * > svg,
.report-export-zoom-toggle:checked + * > :not(label) > svg {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
}
.report-export-zoom-toggle:checked + * img {
  width: auto !important;
  height: auto !important;
  max-width: calc(100vw - 48px) !important;
  max-height: calc(100vh - 48px) !important;
}
.report-export-more-toggle,
.report-export-detail-toggle { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; pointer-events: none; }
.report-export-more-toggle + label,
.report-export-detail-toggle + label { cursor: pointer; }
.report-export-more-toggle:focus-visible + label,
.report-export-detail-toggle:focus-visible + label { outline: 2px solid var(--accent); outline-offset: 2px; }
.report-export-detail-toggle:checked + label > span { rotate: 90deg; }
li.report-export-more { display: block; list-style: none; }
@media screen {
  li.report-export-more:not(:has(> input:checked)) ~ li,
  tr.report-export-more:not(:has(input:checked)) ~ tr,
  tr:not(:has(input.report-export-detail-toggle:checked)) + tr.report-export-detail { display: none !important; }
}
@media print {
  .report-export-more { display: none !important; }
  html { background: none; }
  main { margin: 0; padding: 0; box-shadow: none; max-width: none; }
  details { border: none; padding: 0; }
  details::details-content { content-visibility: visible; display: block; height: auto; }
  .report-export-zoom { display: none; }
${reportPrintRules("main")}
}
@media (max-width: 640px) {
  main { margin: 0; border-radius: 0; padding: 24px 20px 32px; }}
`

// 明るい環境と印刷の色のトークン。画面の CSS を集めたもの（画面はいつも暗い見た目）の後ろに置き、集めた暗い側の値に勝たせる。
// `color-scheme: light` は、暗い環境の印刷でも集めた値の `light-dark()` を明るい側に解かせる。
// 暗い環境の画面では包みが当たらず、集めた画面の値がそのまま効く。
export const REPORT_EXPORT_LIGHT_TOKENS = `
@media print, not (prefers-color-scheme: dark) {
  :root {
${reportPrintLightTokens("normal")}
  }
}
`
