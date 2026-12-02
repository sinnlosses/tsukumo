# 見本で差し込んだ CSS と JS

compare.html の案の画は、疑似セッションの実物の画面に下の CSS と JS を差し込んで撮った。ソースは変えていない。
実装はこの写しをそのまま貼らず、CSS Modules の各ファイルの `@media (max-width: 760px)` と `phoneWidth` の分岐に書き起こす。

## 撮った場面

架空の会話を2つ組み、`--session` で同梱の索引の代わりに読ませた（同梱の `fixture/fake-session/` には足していない）。
どちらも同じ前半を持つ。

1. 依頼（「架空のタスクを進めて、設定の置き場を張り替えたい（架空の依頼）。」）
2. ワークプラン（5フェーズ）の開始
3. セリフ「まずは計画から立てるね。」
4. フェーズ1の完了（中間レポート: 見出し・文・表）
5. セリフ「計画ができたよ。次は置き場を調べるね。」
6. 背景のコマンド `pnpm run test:e2e`（`run_in_background`）の受付と、背景のタスクの一覧の更新
7. フェーズ2の完了（中間レポート: 文とインラインのコード）
8. セリフ「置き場は 8 件、どれも同じ形だったのだ。張り替えに入るね。」

- 作業中（`phone-stream-running`、11手目まで）: 続けて `Edit src/settings/place-store.ts` が走っている。10手目まで（Edit の前）で止めると、走っているのは背景のコマンドだけになる（`now-bg`・`all-bg`）
- 答え待ち（`phone-stream-inquiry`、12手目まで）: 続けてセリフ「張り替える範囲を決めてほしいのだ。」と、同梱の `phone-inquiry-pick` と同じ3択の質問

ホームは空の一時ディレクトリ（`TSUKUMO_HOME`）にしたので、`~/.tsukumo/characters/` のパックは読まれず、同梱のパックの既定（つくもの精霊）で描かれている。
撮影は Playwright の headless shell で、ページを開いて 2.5 秒待ち、下の CSS/JS を当て、本文（`[data-region="main"]`）を末尾か指定の位置へ転がしてから撮った。
作業中の画は、実装では新しい行が届くたびに下端へ追従する（`useStickToBottom`）ので、末尾へ転がした位置を既定にした。

## 画ごとに当てたもの

「土台」は決まっていること（流れにセリフと中間レポートを出し、一覧といまの段を本文から外す）で、`unhide` + `noList` + `noCurrent`。

| 画                                    | 当てたもの                                                    |
| ------------------------------------- | ------------------------------------------------------------- |
| `now-*`                               | なし（今の形）                                                |
| `p1-a`                                | 土台 + `moveNowToStream`・`streamNow` + `balloonOff`          |
| `p1-b`                                | 土台 + `moveNowToStream`・`streamNow` + `markLastSpeech`・`lastSpeechOut` |
| `p1-c`                                | 土台 + `moveNowToStream`・`streamNow`                         |
| `p2-a-top`                            | `p1-b` と同じ（転がしは先頭）                                 |
| `p2-b`                                | `p1-b` + `foldAll`                                            |
| `p2-c`                                | `p1-b` + `foldButLast`                                        |
| `p3-a`・`p3-a-360`                    | 土台 + 1B + `fillPillStatement`・`pillNow`                    |
| `p3-b`                                | `p1-b` と同じ                                                 |
| `p3-c`                                | 土台 + 1B + `moveNowToStage`・`stageNow`                      |
| `p4r-a`                               | 全部の推奨（転がしは先頭）                                    |
| `p4r-b`                               | `p1-b` + `requestPinned`                                      |
| `p4a-a`                               | 土台 + 1B + `foldButLast`（答え待ち）                         |
| `p4a-b`・`p4a-b-up`                   | `p4a-a` + `moveAskToStream`・`askInStream`                    |
| `p4a-c`                               | `p4a-a` + `addAskOpen`・`askFolded`                           |
| `p5-a-mid`                            | `p1-b` と同じ（転がしは 120px）                               |
| `p5-b`・`p5-b-mid`                    | `p1-b` + `stageApart`                                         |
| `all-running*`・`all-bg*`             | 土台 + 1B + `foldButLast` + 3B（全部の推奨）                  |
| `all-inquiry*`                        | `p4a-a` と同じ（全部の推奨。答え待ちではいまの行を出さない）  |

`-steps` は「手順 n件」を、`-log` は吹き出しを、`-detail` は答え待ちのカードの「詳しく」を、`-focus` は入力欄を押してから撮った（`-focus` は 390×500 でキーボードを模した）。

## 差し込んだもの

```ts
export const CSS: Record<string, string> = {
  // 決まっていること: 「済んだフェーズ」の一覧と「いまのフェーズ」の段を本文から外す（流れが持つ）。
  noList: `[class*="_phase-list_"] { display: none !important; }`,
  noCurrent: `[class*="_current-step_"]:not([data-mock]) { display: none !important; }`,
  // 1A 吹き出しを外し、立ち絵だけを残す。
  balloonOff: `[class*="_phone-balloon-body_"] { visibility: hidden !important; }`,
  // 1B 直近のセリフ1件は吹き出しへ移し、流れからは抜く（広い画面の声の帯と同じ規則）。
  lastSpeechOut: `[data-mock="voice-moved"] { display: none !important; }`,
  // 3A ピルに寄せる: いまの手順の一文をピルの見出しの席に出す（フェーズの名前は区間と「手順」で読む）。
  pillNow: `
    [class*="_phone-head_"] [class*="_work-strip-head_"] { display: none !important; }
    [class*="_phone-head_"] [class*="_work-strip-statement_"] {
      display: block !important; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 13px; color: var(--ink);
    }
  `,
  // 3B 流れの末尾のいまの行（ADR 0062 の NowLine の形。見出しを外し、印と一文と秒の1行。背景の手順は2行目）。
  streamNow: `
    [data-mock="now-line"] { display: grid !important; gap: 4px; margin: 14px 0 0; padding: 0 2px; }
    [data-mock="now-line"] [class*="_current-step-heading_"] { display: none !important; }
    [data-mock="now-line"] p { display: flex !important; align-items: center; gap: 8px; margin: 0; font-size: 13px; color: var(--ink-soft); min-width: 0; }
    [data-mock="now-line"] p > span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    [data-mock="now-line"] p::before { content: ""; flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
    [data-mock="now-line"] p[data-mock="bg"]::before { background: transparent; border: 1.5px solid var(--ink-soft); width: 5px; height: 5px; }
  `,
  // 3C 立ち絵の段に置く: 吹き出しの上に、いまの手順の1行（キャラクターがいましていること）。
  stageNow: `
    [data-mock="stage-now"] { display: grid; gap: 2px; margin: 0 0 6px; font-size: 12px; color: var(--ink-soft); min-width: 0; pointer-events: none; }
    [data-mock="stage-now"] span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-mono); }
    [data-mock="stage-now"] span:first-child::before { content: "● "; color: var(--accent); }
    [data-mock="stage-now"] span + span::before { content: "○ "; }
    [class*="_phone-balloon-body_"] { min-width: 0; }
  `,
  // 4-1B 依頼を本文の上端に1行で貼る。
  requestPinned: `
    [class*="_turn-card-request_"] { position: sticky; top: calc(-1 * var(--region-padding, 14px)); z-index: 3; padding-top: 8px; padding-bottom: 8px;
      background: linear-gradient(to bottom, var(--ground) 80%, transparent); }
    [class*="_turn-card-request_"] [class*="_request-lines_"] { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; }
    [class*="_turn-card-request_"] [class*="_request-time_"] { display: none; }
  `,
  // 4-2B お伺いのカードを流れの末尾に置く（入力欄の上の段は空ける）。
  askInStream: `[data-mock="ask-in-stream"] { margin-top: 16px; }`,
  // 4-2C 答え待ちのカードを畳む（頭と問いの1行と「開いて答える」だけ。押すと今のカードに開く）。
  askFolded: `
    [class*="_pending-ask-card-reason_"], [class*="_pending-ask-card-chips_"], [class*="_pending-ask-card-actions_"] { display: none !important; }
    [class*="_pending-ask-card-question_"] { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    [data-mock="ask-open"] { display: block; width: 100%; margin-top: 10px; height: 44px; border-radius: 12px; border: 0; background: var(--state-warn); color: var(--ground); font: inherit; font-weight: 700; }
  `,
  // 5B 立ち絵の段を本文に重ねず、本文の下の別の段にする（本文は立ち絵の段の上端で終わる）。
  stageApart: `
    [class*="_layout-grid_"] { grid-template-rows: minmax(0, 1fr) auto auto auto !important; --phone-stage-overlap: 0px !important; }
    [class*="_layout-grid_"] [data-region="main"], [class*="_layout-grid_"] [data-region="character"], [class*="_layout-grid_"] [data-region="dispatch"] { grid-row: auto !important; }
    [class*="_layout-grid_"] [data-region="character"] { position: static !important; pointer-events: auto !important; }
    [class*="_layout-grid_"] [data-region="character"]::before { display: none !important; }
  `,
}

export const JS: Record<string, string> = {
  // 決まっていること: 流れのセリフと中間レポートを狭い画面でも出す（`.phone-hidden` と Disclosure の `.hidden-on-narrow` の規則を外す）。
  unhide: `(() => {
    let removed = 0
    const sweep = (list) => {
      for (let i = list.cssRules.length - 1; i >= 0; i--) {
        const rule = list.cssRules[i]
        if (rule instanceof CSSMediaRule && rule.conditionText.includes('max-width: 760px')) {
          for (let j = rule.cssRules.length - 1; j >= 0; j--) {
            const inner = rule.cssRules[j]
            if (inner.selectorText && (inner.selectorText.includes('phone-hidden') || inner.selectorText.includes('hidden-on-narrow'))) { rule.deleteRule(j); removed++ }
          }
        } else if (rule.cssRules) sweep(rule)
      }
    }
    for (const sheet of document.styleSheets) { try { sweep(sheet) } catch {} }
    return removed
  })()`,
  // 1B: 流れの最後のセリフの行に印（CSS の lastSpeechOut が消す）。
  markLastSpeech: `(() => {
    const rows = document.querySelectorAll('[class*="_conversation-stream_"] [class*="_stream-row-character_"]')
    const last = rows[rows.length - 1]
    if (last) last.dataset.mock = 'voice-moved'
  })()`,
  // 2B: 中間レポートを全部畳む。2C: 最新の1件だけ開き、前は畳む。
  foldAll: `document.querySelectorAll('[class*="_conversation-stream_"] details[data-report-step]').forEach((d) => { d.open = false })`,
  foldButLast: `(() => { const all = [...document.querySelectorAll('[class*="_conversation-stream_"] details[data-report-step]')]; all.forEach((d, i) => { d.open = i === all.length - 1 }) })()`,
  // 3B: いまの段を流れの末尾へ移し、背景の手順を2行目に足す（背景の行の字は見本の固定の語。実装は背景のタスクの一覧から作る）。
  moveNowToStream: `(() => {
    const now = document.querySelector('[class*="_current-step_"]')
    const stream = document.querySelector('[class*="_conversation-stream_"]')
    if (!now || !stream) return
    now.dataset.mock = 'now-line'
    stream.after(now)
    if (now.textContent.includes('背景で')) return
    const bg = document.createElement('p')
    bg.dataset.mock = 'bg'
    bg.innerHTML = '<span>背景で pnpm run test:e2e</span>'
    now.append(bg)
  })()`,
  // 3A: ピルの一文の席に、いまの手順の対象を入れる（狭い画面は一文を描いていないので、見本では今の行の字から写す）。
  fillPillStatement: `(() => {
    const text = document.querySelector('[class*="_current-step-text_"]')?.textContent ?? ''
    const st = document.querySelector('[class*="_phone-head_"] [class*="_work-strip-statement_"]')
    if (!st) return
    st.textContent = text.replace(/^(Edit|Bash|Read|Write)\\s+/, '').replace(/\\s*·\\s*[0-9分秒]+$/, '')
  })()`,
  // 3C: いまの手順を吹き出しの上へ。
  moveNowToStage: `(() => {
    const text = document.querySelector('[class*="_current-step-activity_"]')?.textContent ?? ''
    const body = document.querySelector('[class*="_phone-balloon-body_"]')
    if (!body) return
    const box = document.createElement('div')
    box.dataset.mock = 'stage-now'
    box.innerHTML = '<span></span>' + (text.includes('背景で') ? '' : '<span>背景で pnpm run test:e2e</span>')
    box.firstChild.textContent = text
    body.prepend(box)
  })()`,
  // 4-2B: 答え待ちのカードを流れの末尾へ移す。
  moveAskToStream: `(() => {
    const card = document.querySelector('[class*="_pending-ask-card_"]')
    const stream = document.querySelector('[class*="_conversation-stream_"]')
    const holder = document.querySelector('[class*="_layout-inquiry_"]')
    if (!card || !stream || !holder) return
    card.dataset.mock = 'ask-in-stream'
    stream.after(card)
    holder.replaceChildren()
  })()`,
  // 4-2C: 畳んだカードに「開いて答える」を足す。
  addAskOpen: `(() => {
    const scroll = document.querySelector('[class*="_pending-ask-card-scroll_"]')
    if (!scroll) return
    const b = document.createElement('button')
    b.dataset.mock = 'ask-open'
    b.textContent = '開いて答える（3択）'
    scroll.after(b)
  })()`,
}
```

## 測り方

ブラウザの中で `getBoundingClientRect` を読んだ値（ビューポートの px）。

- 本文の高さ: 転がる区画（`[data-region="main"]`）の高さ。中身の高さはその `scrollHeight`
- 末尾の部品の下端: 本文の中身（`[data-main-view-content]`）の子孫のうち、大きさのある末端の要素の下端の最大（閉じた `details` の中身と、空の `.turn-card-inquiry` は除く）
- 立ち絵の段の上端: 立ち絵の箱（`[data-phone-figure]`）の上端
- 横スクロール: `document.documentElement.scrollWidth > innerWidth`。どの画でも無かった
