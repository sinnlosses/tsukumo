# 見本で差し込んだ CSS と JS

compare.html の改善後の画は、疑似セッションの実物の画面に下の CSS と JS を差し込んで撮った。ソースは変えていない。
実装はこの写しをそのまま貼らず、CSS Modules の各ファイルの `@media (max-width: 760px)` の中に書き起こす。
採用されたのは planA（レポートで本文を立ち絵の後ろまで流す。答え待ちは今のまま）と 2〜7 件目。planB は採らなかった。

```ts
export const CSS: Record<string, string> = {
  // 案A（採用。ただし答え待ちは今のまま）: 立ち絵の段を本文の下端に重ねる層にし、本文を入力欄の上端まで伸ばす。
  planA: `
    [class*="_layout-grid_"] { grid-template-rows: minmax(0, 1fr) auto auto !important; }
    [data-region="main"] { grid-row: 1 !important; grid-column: 1 / -1 !important; }
    [data-region="character"] {
      grid-row: 1 !important; grid-column: 1 / -1 !important; align-self: end; position: relative; z-index: 2; pointer-events: none;
    }
    [data-region="character"]::before {
      content: ""; position: absolute; inset: -48px 0 0 0; z-index: -1; pointer-events: none;
      background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--ground) 70%, transparent) 45%, color-mix(in srgb, var(--ground) 82%, transparent));
    }
    [data-region="character"] [class*="_phone-balloon-portrait_"], [data-region="character"] [class*="_phone-balloon-bubble_"] { pointer-events: auto; }
    [class*="_layout-inquiry_"] { grid-row: 2 !important; grid-column: 1 / -1 !important; }
    [data-region="dispatch"] { grid-row: 3 !important; grid-column: 1 / -1 !important; }
    [class*="_main-turns_"]::after { content: ""; display: block; height: 174px; }
  `,
  // 2. 見た目は変えず、押す範囲だけ広げる。
  hit: `
    [class*="_work-strip-line_"] button[aria-label^="手順"],
    [class*="_screen-nav-session-tag-button_"] { position: relative; overflow: visible !important; }
    [class*="_work-strip-line_"] button[aria-label^="手順"]::after { content: ""; position: absolute; inset: -10px -4px; }
    [class*="_screen-nav-session-tag-button_"]::after { content: ""; position: absolute; inset: -4px -7px -4px -18px; }
  `,
  // 3. 頭の2段目に、いまの状態を言う静かなピル（迎える場面だけ。答え待ちは帯が既にある）。
  pill: `
    [data-mock="pill"] {
      flex: 1 1 auto; min-width: 0; box-sizing: border-box; display: flex; align-items: center; gap: 8px;
      min-height: 40px; padding: 0 16px; border: 1px solid var(--panel-edge); border-radius: var(--radius-pill);
      background: var(--panel-glass); color: var(--ink-soft); font-size: var(--font-label); font-weight: 700; white-space: nowrap;
    }
    [data-mock="pill"] i { width: 8px; height: 8px; border-radius: 50%; background: var(--ink-soft); flex: none; }
  `,
  // 4. モデル・effort・許可モードの札に短い字を添える。
  chipLabel: `
    [data-mock="chip-label"] { font-size: 12px; line-height: 1; color: var(--ink-soft); white-space: nowrap; }
    [class*="_run-setting-select-button_"] { gap: 4px !important; padding-inline: 6px 4px !important; }
    [class*="_run-setting-group_"] { gap: 4px !important; }
    [class*="_run-setting-effort_"] { width: auto !important; }
    @media (max-width: 379px) {
      [class*="_run-setting-select-chevron_"] { display: none !important; }
      [class*="_run-setting-select-button_"] { padding-inline: 8px !important; }
    }
  `,
  // 5. 頭の2段目、≡ の左に小さな使用量のカード。
  usage: `
    [data-mock="usage"] {
      flex: none; box-sizing: border-box; display: inline-flex; align-items: center; gap: 5px;
      height: 44px; padding: 0 9px; border: 1px solid var(--panel-edge); border-radius: var(--radius-pill);
      background: var(--panel-glass); color: var(--ink); font: inherit; cursor: pointer;
    }
    [data-mock="usage"] svg { width: 16px; height: 16px; flex: none; transform: rotate(-90deg); }
    [data-mock="usage"] .track { fill: none; stroke: color-mix(in srgb, var(--ink) 16%, transparent); stroke-width: 2; }
    [data-mock="usage"] .arc { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linecap: round; }
    @media (max-width: 379px) {
      [class*="_phone-head_"]:has([data-mock="usage"]) [class*="_work-strip-toggle-mark_"] { display: none !important; }
    }
    [class*="_phone-head_"]:has([data-mock="usage"]) {
      [class*="_work-strip-line_"] { gap: 5px !important; }
      [class*="_work-strip_"] { padding-left: 12px !important; }
      [data-mock="usage"] { padding: 0 7px; gap: 4px; }
    }
    [data-mock="usage"] b { font-size: 12.5px; font-weight: 700; line-height: 1; white-space: nowrap; font-variant-numeric: tabular-nums; }
  `,
  // 6. 部屋の名前を落とし、おすすめの題と理由を2行まで折り返す。
  wrap: `
    [class*="_screen-nav-project_"] { display: none !important; }
    [class*="_screen-nav-session-tag-button_"]::after { inset: -4px -12px; }
    [class*="_card-id_"], [class*="_card-reason_"] > span {
      display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;
      white-space: normal !important; overflow: hidden; overflow-wrap: anywhere;
    }
    [class*="_card-head_"] { align-items: flex-start !important; }
    [class*="_card-reason_"] { align-items: flex-start !important; }
  `,
  // 7. 作業中の手順の行・経過の行を 13px・一段濃いインクへ。時刻も同じインクへ。
  ink: `
    [class*="_current-step-heading_"], [class*="_current-step-activity_"], [class*="_current-step-text_"] { font-size: 13px !important; }
    [class*="_current-step-heading_"], [class*="_current-step-activity_"]:not([class*="_is-asking_"]),
    [class*="_current-step-activity_"]:not([class*="_is-asking_"]) [class*="_current-step-text_"] { color: var(--ink-soft) !important; }
    [class*="_work-strip-head"], [class*="_work-strip-elapse"] { font-size: 12.5px !important; }
    [class*="_work-strip-elapse"] { color: var(--ink-soft) !important; }
    [class*="_phone-balloon-time_"], [class*="_request-time_"] { color: var(--ink-soft) !important; }
  `,
}

/** 5. 使用量のカードを足し、帯の語が切れるときだけ短い語へ縮める。経過の秒数は落とさない。 */
export function addUsage(): void {
  const head = document.querySelector('[class*="_phone-head_"]')
  const toggle = head?.querySelector('[class*="_nav-drawer-toggle_"]')
  if (head === null || head === undefined || toggle === null || toggle === undefined) return
  const chip = document.createElement("button")
  chip.dataset.mock = "usage"
  chip.type = "button"
  chip.setAttribute("aria-label", "使用量 7日 61%。押すと使用量を開く")
  chip.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle class="track" cx="8" cy="8" r="6"/><circle class="arc" cx="8" cy="8" r="6" stroke-dasharray="23 38"/></svg><b>61%</b>`
  head.insertBefore(chip, toggle)
  const shorter: Record<string, string> = { 返事を待っています: "答え待ち", できました: "完了" }
  const word = head.querySelector<HTMLElement>('[class*="_work-strip-head"]')
  const text = word?.textContent ?? ""
  if (word !== null && word.scrollWidth > word.clientWidth + 1 && shorter[text] !== undefined) {
    word.textContent = shorter[text]
  }
}

/** 4. 札に短い字（見本では固定の語。実装は今の値から作る）。 */
export function addChipLabels(): void {
  const words: Record<string, string> = { モデル: "Opus", effort: "Med", 許可モード: "自動" }
  for (const select of document.querySelectorAll('select[class*="_run-setting-select_"]')) {
    const kind = (select.getAttribute("aria-label") ?? "").split(" ")[0] ?? ""
    const word = words[kind]
    const icon = select.querySelector('[class*="_run-setting-select-icon_"]')
    if (word === undefined || icon === null) continue
    const label = document.createElement("span")
    label.dataset.mock = "chip-label"
    label.textContent = word
    icon.after(label)
  }
}
```
