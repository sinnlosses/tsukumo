# 見本で差し込んだ CSS と JS

compare.html の案の画は、疑似セッションの実物の画面に下の CSS と JS を差し込んで撮った。ソースは変えていない。
実装はこの写しをそのまま貼らず、部品（`PresentationalQuestionRecord`・`PresentationalAnswerPost`・入力欄の頭）と CSS Modules の `@media (max-width: 760px)` に書き起こす。

## 撮った場面

架空の会話を1つ組み、`--session` と同じ形（索引 `index.json` と場面 `phone-redo.json` を同じ階層に置き、`TSUKUMO_FAKE_SESSION` で索引を読ませる）で読ませた。
索引の `opening` は同梱の索引のものを写し、`turns` は `phone-redo` だけにした。同梱の `fixture/fake-session/` には足していない。

1. 依頼（「架空の置き場を張り替えたい（架空の依頼）」）
2. セリフ「張り替える範囲を確かめたいのだ。」
3. `AskUserQuestion` の `tool-started` と `pending-changed`（題「範囲」・3択）、続けて空の `pending-changed`
4. `question-answered`（`chosen`: 「まとめて張り替える (推奨)」）と `tool-finished`
5. セリフ「まとめて張り替えるね。書き出しの形も聞かせてほしいのだ。」
6. 2問目の質問（題「書き出し」・2択）を 3・4 と同じ形で出し、「古い形」と答える
7. セリフ「古い形で書き出すね。8件を順に張り替えるのだ。」
8. `turn-finished` は 1 時間後に置き、撮るあいだは作業中のままにした

ホームは空の一時ディレクトリ（`TSUKUMO_HOME`）にしたので、`~/.tsukumo/characters/` のパックは読まれず、同梱のパックの既定（つくもの精霊）で描かれている。
撮影は Playwright の headless shell で、`launchFakeScene`（`scripts/capture/lib/fake-scene-launch.ts`）で起こし、ページを開いて 2.5 秒待ち、下の CSS/JS を当て、本文（`[data-region="main"]`）を末尾へ転がしてから撮った。

## 画ごとに当てたもの

| 画               | 当てたもの                                                        |
| ---------------- | ----------------------------------------------------------------- |
| `now`・`now-360` | なし（今の形）                                                    |
| `now-wide`       | なし（1400×900。広い画面の答えの投稿と「答え直す」）              |
| `a`・`a-360`     | `cardFoot`（CSS と JS）                                           |
| `a-pressed`      | `a` と同じ + 入力欄に「（答え直し）書き出し: 」を打ってフォーカス |
| `b`・`b-360`     | `postRedo`（CSS）+ `answerPosts`（JS）                            |
| `c`・`c-360`     | `composerHead`（CSS と JS）                                       |

`a-pressed` は押した結果（下書きに足す）を入力欄へ直に打って再現した。差し込んだ口は押しても何もしない。

## 差し込んだもの

```ts
export const CSS: Record<string, string> = {
  // A: いちばん新しい答えのカードの下端の段。仕切り線と、右寄せの「答え直す」（高さ 44px）。
  cardFoot: `
    [data-mock="redo-foot"] { display: flex; justify-content: flex-end; align-items: center; margin: 10px -4px -6px; padding-top: 2px; border-top: 1px solid var(--rule); }
    [data-mock="redo-foot"] button { min-height: 44px; padding: 0 10px; border: 0; background: none; color: var(--accent); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  `,
  // B: 広い画面の「答え直す」の押せる所を 44px に広げる。
  postRedo: `
    [class*="_answer-post_"] button { min-height: 44px; padding-inline: 10px; }
  `,
  // C: 入力欄の頭の1行。直前の答えと「答え直す」の札（高さ 44px）。
  composerHead: `
    [data-mock="redo-head"] { display: flex; align-items: center; gap: 8px; min-width: 0; margin: 0 0 6px; padding: 0 2px 0 4px; font-size: 12px; color: var(--ink-quiet); }
    [data-mock="redo-head"] span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    [data-mock="redo-head"] b { color: var(--ink-soft); font-weight: 600; }
    [data-mock="redo-head"] button { flex: none; min-height: 44px; padding: 0 12px; border: 1px solid var(--rule); border-radius: 999px; background: none; color: var(--accent); font: inherit; font-size: 13px; font-weight: 600; }
  `,
}

export const JS: Record<string, string> = {
  // A: いちばん新しいやり取りのいちばん新しい答えのカードの下端に「答え直す」の段を足す。
  cardFoot: `(() => {
    const faces = document.querySelectorAll('[data-region="main"] [class*="_tool-block-face_"]')
    const face = faces[faces.length - 1]
    if (!face) return
    const foot = document.createElement('div')
    foot.dataset.mock = 'redo-foot'
    foot.innerHTML = '<button type="button" data-mock="redo">答え直す</button>'
    face.append(foot)
  })()`,
  // C: 入力欄の頭に、直前の答えと「答え直す」の1行を足す（カードは今のまま）。
  composerHead: `(() => {
    const box = document.querySelector('[class*="_dispatch-phone-box_"]')
    if (!box) return
    const row = document.createElement('div')
    row.dataset.mock = 'redo-head'
    row.innerHTML = '<span>直前の答え <b>書き出し: 古い形</b></span><button type="button" data-mock="redo">答え直す</button>'
    box.before(row)
  })()`,
}

// B: 同じ場面を 1400×900 で開いて、聞いた1行（`_question-asked_`）と答えの投稿（`_answer-post_`）の outerHTML を順に写し、
// スマホ幅のページで答えた質問のカード（`_tool-block_`）を i 番目どうし置き換える。CSS Modules の名前は同じ組み立てなので、
// 写した DOM にはスマホ幅の規則がそのまま当たる。「答え直す」は広い画面が描いた最後の投稿の Button。
const answerPosts = (h: { asked: string[]; posts: string[] }) => {
  const cards = [...document.querySelectorAll('[data-region="main"] [class*="_tool-block_"]')]
  cards.forEach((card, i) => {
    const t = document.createElement("template")
    t.innerHTML = (h.asked[i] ?? "") + (h.posts[i] ?? "")
    card.replaceWith(t.content)
  })
}
```

## 測り方

ブラウザの中で `getBoundingClientRect` を読んだ値（ビューポートの px）。

- 押せる所: 「答え直す」（`[data-mock="redo"]`、B は `[class*="_answer-post_"] button`）の幅・高さ・上端・下端
- 隠れ: 「答え直す」の中心で `document.elementFromPoint` が「答え直す」かその中身以外を返したか。どの画でも隠れていなかった
- 本文の高さ: 転がる区画（`[data-region="main"]`）の高さ。中身の高さはその `scrollHeight`
- 立ち絵の段の上端: 立ち絵の箱（`[data-phone-figure]`）の上端
- 横スクロール: `document.documentElement.scrollWidth > innerWidth`。どの画でも無かった
