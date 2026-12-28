// E2E のシナリオが選ぶビューポートの大きさ。

/**
 * ビューポートの大きさ。広いほうはカタログを撮る道具の広いビューポートと同じ。狭いビューポートの積み替えを見る
 * シナリオだけ `narrow` を使う。`large` と `medium` は、領域の寸法をビューポートの大きさごとに測るシナリオが使う。
 * `ultrawide` は、やり取りの列を開いたまま本文の容器が 692px 以上残る幅（3列では 1400px だと本文の容器が足りない）。
 * `tier-edge-medium` と `tier-edge-large` はサイドバーを柱に畳む段の境目の両側（畳んだサイドバーの列の 56px を足したビューポートの幅）、`compact` は柱の段でやり取りの列が既定で畳まれる幅。
 * `phone` はスマホの縦のビューポート（`phone-short` は背の低いもの）、`tier-edge-narrow` と `tier-edge-rail` は狭い画面の形と柱の段の境目の両側。
 * `narrow-short` は狭い画面の形で背の低いもの（1400×900 の窓をブラウザで 200% に拡大したのに当たる）。
 * `reflow` は 1280×1024 の窓をブラウザで 400% に拡大したのに当たる（WCAG 1.4.10 の 320 CSS px 幅）。
 * `tablet` はタブレットの縦のビューポート。`phone-keyboard` と `tablet-keyboard` は、`phone` と `tablet` でソフトウェアキーボードが出て縮んだ高さ。
 */
export const VIEWPORTS = {
  wide: { width: 1400, height: 900 },
  narrow: { width: 720, height: 900 },
  "narrow-short": { width: 700, height: 450 },
  reflow: { width: 320, height: 256 },
  phone: { width: 390, height: 844 },
  "phone-short": { width: 360, height: 740 },
  "phone-keyboard": { width: 390, height: 500 },
  tablet: { width: 768, height: 1024 },
  "tablet-keyboard": { width: 768, height: 640 },
  "tier-edge-narrow": { width: 760, height: 844 },
  "tier-edge-rail": { width: 761, height: 844 },
  large: { width: 1440, height: 900 },
  ultrawide: { width: 1920, height: 1080 },
  medium: { width: 1024, height: 768 },
  "tier-edge-medium": { width: 1156, height: 768 },
  "tier-edge-large": { width: 1157, height: 768 },
  compact: { width: 800, height: 768 },
} as const satisfies Record<string, { readonly width: number; readonly height: number }>
