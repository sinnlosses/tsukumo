# ブラウザ側: 状態と描き方

ステータス: **正典**。入口は `docs/architecture/browser.md`（ブラウザ側の全体）。

責務: ブラウザ側（`src/browser/`）の状態の持ち方・Markdown・立ち絵の動き。
読む時: store・Markdown の描画・立ち絵の動きを足す・直すとき。
直す時: ブラウザ側の状態の格納先・描き方を変えたとき。

## browser

### 状態の持ち方

| 状態                                                                   | 格納先                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SessionState`                                                         | `browser/stores/session.ts` の zustand の store `useSession`（`applySessionEvent` で `events` を畳み、`hello` で置き換える）。部品はセレクタで**自分が読む値だけ**を購読する                                                                                                                                                                                           |
| 接続中 / 切断中、プロトコルの版違い                                    | 同じ store に相乗りさせる（`SessionState` には入れない）。接続は `<Root>` が `useSessionConnection()` で張る                                                                                                                                                                                                                                                           |
| 選んでいるターン（`turnId`）                                           | `location.hash` の `turn`（`#?turn=3`。最新を選んでいるあいだは書かない）。`browser/stores/turn-selection.ts` の `useTurnSelection()` が hash と姿から導く（自分では状態を持たない）                                                                                                                                                                                   |
| 読んでいるやり取り                                                     | `components/page/conversation/stores/reading-turn.ts` の zustand の store。位置から決めて書くのは `usePaperPosition` で、読むのは `useReadingTurn()`                                                                                                                                                                                                                   |
| 入力欄の下書き                                                         | `browser/components/page/conversation/stores/composer-draft.ts` の zustand の store（**失敗の表示の「同じ依頼を入れ直す」も末尾へ足す**ので `<Composer>` のローカル状態にしない）                                                                                                                                                                                      |
| 前後の部品（両側が画像）の見せ方（並べる・切り替え・重ねる）           | `CompareSwap` のローカル状態。`localStorage` に**選び方だけ**保存（`renderer/compare-view.ts`。読めない値は並べる）                                                                                                                                                                                                                                                    |
| 紙の見せ方（並べる・後だけ・前だけ。`before-after` の対の全部が読む）  | `A2uiReport` のローカル状態（`PairViewContext`）。保存しない（読み込み直すと並べる）                                                                                                                                                                                                                                                                                   |
| 候補の開閉と選択位置                                                   | `<Composer>` のローカル状態                                                                                                                                                                                                                                                                                                                                            |
| 入力欄のサーフェス（素の `<textarea>` かマークダウンエディタか）       | `<Composer>` のローカル状態。`localStorage` に**モードだけ**保存（下書きは保存しない）。サーフェスを差し替えても下書きは store が持ったまま                                                                                                                                                                                                                            |
| お伺いの選択（送る前）・何問目を見ているか・入力欄に書いた答え         | `browser/components/page/conversation/stores/inquiry-draft.ts` の zustand の store（**お伺いのカードと入力欄の両方が読み書きする**ので機能のローカル状態にしない。許可要求も質問も同じ形で持ち、どの答え待ちに対する下書きかも持つ）。画面に出す形へ畳むのは `components/hooks/use-inquiry-answer.ts`、形の型と選択肢を札の行へ畳む純関数は `domain/inquiry-answer.ts` |
| メインビューに出している中身（`MainViewContent`）                      | `browser/components/page/conversation/stores/main-view-content.ts` の zustand の store（姿の移り変わりを `useSession` の購読で畳む。画面を離れてアンマウントされても失わないよう、部品の state にしない。`report` は、フェードで消えているあいだだけ閉じる直前の姿を `before` に持ち、流れ・声の帯・いまの行は `useShownSession` でその姿を読む）                      |
| 進み具合のプログレスバーの手順の一覧の開閉                             | `browser/components/page/conversation/stores/work-strip-step-list.ts` の zustand の store（**失敗の表示からも失敗の行を指して開く**ので `<WorkStrip>` のローカル状態にしない。開いたやり取りと、開いた一覧をどこへ連れていくか〔失敗の行・下線の区間から指したフェーズの行〕を持ち、やり取りが替わると閉じて見える）                                                   |
| 畳んだやり取りのうち開いたもの                                         | `browser/components/page/conversation/stores/opened-turn.ts` の zustand の store `useOpenedTurns`（メモリだけで保存しない。セッションの世代が違えば読まない）                                                                                                                                                                                                          |
| 次に移るやり取り（列の行・キー・下端の口・送信）                       | `browser/components/page/conversation/stores/turn-travel.ts` の zustand の store `useTurnTravel`（`location.hash` の `turn` を書くのもここ。移り終えたら `usePaperPosition` が消す）                                                                                                                                                                                   |
| メインビューの位置（末尾にいるか・読んでいる行とずれの px）            | `usePaperPosition` の ref と state（ほかの画面へ移って戻るときも、メインビューは隠すだけでアンマウントしないので残る。保存しない）                                                                                                                                                                                                                                     |
| 進み具合のプログレスバーの下線の区間を押したときのフェーズの詳細の開閉 | `useWorkStripSteps` の `togglePhase`・`closePhase`（手順の一覧と同じ `opened` の1つの値で持つので、同時に開くのは1つだけ。やり取りが替わると閉じて見える。保存しない）                                                                                                                                                                                                 |
| 経過時間などの1秒の刻み                                                | `browser/stores/clock.ts` の `useNowWhile`（購読者がいるあいだだけ `setInterval` を1本立て、秒の境目に揃えて全部品へ配る。部品ごとにタイマーを持たない。ページが隠れているあいだは止まり、表に戻った直後に1回刻み直す）                                                                                                                                                |
| セッションの切り替え画面の開閉                                         | `browser/stores/session-switcher-request.ts` の zustand の store（**始め方の一覧の「前のやり取りを見る」からも開く**ので帯のセッションのラベルのローカル状態にしない）                                                                                                                                                                                                 |
| 経過時間の秒数                                                         | `useNowWhile` の刻みから `turn` の `startedAt` を引いて計算する（`<TurnStatus>` ほか。自前のタイマーは持たない）                                                                                                                                                                                                                                                       |
| 領域の比率                                                             | `<Layout>`。`localStorage` に**比率だけ**保存（会話は保存しない）                                                                                                                                                                                                                                                                                                      |
| 柱から重ねて開いたサイドバーの開閉                                     | `useConversationLayout` の中の `usePopover`（保存しない。中くらいのビューポート幅の段を出たら閉じる）                                                                                                                                                                                                                                                                  |
| 出している画面（会話 / キャラ / トークン / 成果）                      | `location.hash` の `?` より前（`stores/screen.tsx` の `useScreen()` が `hashchange` を読む）。保存しない（URL が持つ。`docs/architecture/screen-design.md` 13.6）。hash の書き方は `stores/location-hash.ts` だけ                                                                                                                                                      |

状態は **zustand の `create()`** で書き、`Context` の `Provider` で配らない
（配置先は `docs/architecture/browser-box.md` の基準で決め、複数の領域が読むなら `browser/stores/`、1つの画面だけが読むならその画面の `stores/`。書き方と `useShallow` の使いどころは `docs/coding-standards.md`「zustand の store」）。**姿そのものを
購読しない**（読む値が変わっていない部品まで毎フレーム描き直しになる）ので、部品はセレクタで読む値だけを取る。
届いた `events` は `useSessionConnection` が**次の描画の手前（`requestAnimationFrame`）まで溜め、到着順につないで1回の差し替え**にする
（答え待ちが動くフレームも区別しない）。**ページが隠れている間（`document.hidden`）は、届くたびに store の手元の姿へ畳み（`set` はしない。イベントの列は持たず、保持するのは姿1つ分）、表に戻った `visibilitychange` で1回で差し替える**
（答え待ちの変化とターンの境目〔`request`・`turn-started`・`pending-changed`・`turn-finished`・`turn-resumed`・`session-ended`〕を含むときは隠れていても畳んだ分と合わせてすぐ差し替える。タブの題の印のため）。
**`hello` は隠れていても溜めずにその場で置き換え、手元に畳んでいた分は捨てる**。
`startTransition` は使わない（zustand は `useSyncExternalStore` で購読するので、外部の store の描き直しは同期レーンで走る）。
**`location.hash` を正典にする状態は zustand に写さない**（`useHashRoute` が `useSyncExternalStore` で直接
購読する。写すと hash と store の2か所に持つことになる）。

### Markdown（`features/report/renderer/markdown-renderer.tsx`）

```
react-markdown
  remarkPlugins: [remark-gfm]
  rehypePlugins: [rehype-raw, [rehype-sanitize, schema], rehype-highlight]
  components: { code: フェンスの言語で FenceFigure（MermaidBlock / ChartBlock など）/ 通常 に振り分け, a: 許可スキームだけ }
```

- Markdown 一式は**置かれる機能 `features/report/`** に置く（`shared/report/`・`server/report/` と同じ名前の語彙の塊で、
  画面の中の他の部品を import せずに書ける。読み手は `<Report>`・お伺いのカード・質問の記録・タスク見出し行。
  形は `docs/architecture/adr/0027-markdown-component-entry.md`）。外から引く入口は `markdown.tsx` で、
  `import()` で読む描画一式は `renderer/` に入る。`.detail-block` の class 名は入口が `detailBlockClassName` で公開し、
  外の部品は CSS を import しない。`block-split.ts` は `report/domain/`、`repository-link.tsx` は
  `features/report/` の直下
- **`schema` は許可リスト**（Markdown が作る要素と、tsukumo が部品から組む HTML の要素・属性）。SVG は tsukumo が組む要素と座標の属性だけで、色・変形・`g` は通さない。
  `class` は記法の名前（`report-notation.ts` の語彙）と言語の class（`language-…`）だけを1語ずつ残し、
  画面の部品の class（CSS Modules のハッシュ付きの名前・Astryx の名前）は落とす。`style` 属性は
  `schema` の外の `style-allowlist.ts`（`rehypeStyleAllowlist`。`rehypeSanitize` の直前に差す）が、
  tsukumo が棒・目盛・点に付ける形（`width` / `margin-left` の割合と `flex` の数値3つ）だけを残し、
  それ以外の宣言が1つでもあれば属性ごと落とす。**規約
  （`report-notation.ts`）・schema・部品（`notation.tsx`）・CSS の4つは同じコミットで揃える**
- **記法の class 名は部品に解決する**（`notation.tsx`）。モデルが書くのは骨格（`note` / `badge` など）で、
  **CSS が受ける class 名（`report-` 付き）は tsukumo が付ける**ので、モデルの書いた文字列とセレクタが
  直接つながらない。部品の変換は足し算だけで、**サニタイズを通った知らない class 名と `style` 属性は素通し**
- **class の置き換えが掛かるのは `div`・`aside`・`span`・`ol`・`li` だけ**（`REPORT_COMPONENTS`）。`svg` の中身の
  class はハッシュ名にならず CSS に当たらないので、親の要素からの子孫の規則（例: `.report-stat b > svg`）で当てる
- 引用 `> `・ネストしたリスト・水平線・列揃え（`:---:`）・コードスパンの中の HTML は GFM の仕様どおりに
  描ける。`report-notation.ts` は「描けない記法」の迂回を持たない
- **流れる本文**: 欄ごとに入れ物を作り、欄の中の書きかけの Markdown を空行で塊に割り、塊ごとの部品にする（鍵は塊の文字列。描き直しの省略は React Compiler に任せる）。
  描き直すのは末尾の塊だけ。**コードフェンスと HTML ブロックの中の空行では割らない**
  （フェンスは表や見出しに化けないため、HTML は `<details>` の中身が外へこぼれないため。
  HTML は閉じタグが必須の要素だけを深さで数え、閉じタグを省ける `p` / `li` / `td` などは数えない
  ——省略された閉じタグを待つと以降ずっと割れなくなる）。**閉じていないものは末尾の塊の中に
  閉じる**ので、書きかけの間だけその塊は毎回描き直される
- **描き終えた木はモジュールの LRU（`hast-cache.ts`。上限 200 件）に塊の文字列で持つ**。ターンを行き来して
  塊の部品がマウントごと作り直されても、同じ文字列は parse・サニタイズ・色付けを走らせず覚えた木を使う。
  メモリの中だけで、ディスクにもログにも出さない。質問の preview は画像の経路を足す処理が付くので持たない

### 立ち絵の動き

**立ち絵は「1枚の矩形」として扱う**（`docs/requirements.md` 4.3）。`<Portrait>` が動かすのは
**位置・大きさ・傾き・上下・不透明度**だけで、**素材の中身には触らない**（素材は利用者が用意するので、
作られ方を当てにできない。見返りに SVG でも PNG でも GIF でも同じだけ動く）。

- **まばたき・表情のクロスフェード・部分の動きは作らない**（素材の構造に依存するため）。
  Lottie / Live2D も同じ理由で採らない
- **動くのは利用者の注意が空いているときだけ。** `SessionState` から「いま読んでいるか、待っているか」を
  決め、**読んでいる間は呼吸だけに落とす**
- 作るのは11。**祝う**（タスクの作業が検証を通して完了した直後に2回跳ねる）/ **身を乗り出す**（声が届いた瞬間に横へ寄って傾く）/ **首をかしげる**（声が届いた瞬間に傾く）/ **沈む**（声が届いた瞬間に下へ沈む）/ **呼ぶ**（答え待ちの始まりと、隠れていたタブが見えるようになった直後だけ、横へ寄って傾く）/
  **うなずく**（送った直後に下へ小さく傾く）/ **呼吸**（常時のごく小さい上下）/ **待っている間の移動**（ターン進行中に
  領域の中をゆっくり歩く）/ **書いている**（メインが `report` の引数を書いている間、
  筆を運ぶように小さく速く横へ揺れる）/ **完了の反応**（小さく跳ねる）/ **失敗でびくっ**（一瞬のけぞる）
- **動きは画面の局面で決める**。優先は、びくっ → 祝う・跳ねる → 呼ぶ → 届いた瞬間の動き → うなずく → 続く動き。
  材料は `turn`・いちばん新しいやり取りの最後の `report` の `task` と `checks`（`newestTurnFinishedTask`）・ツールの失敗の時刻・`report` を書いているか・バックグラウンドの作業の有無
  （`backgroundTasks`）・答え待ちの最初の1件の `askedAt`・声が届いた時刻と動き（`useSpeechArrival`）・タブの見え隠れ・このタブが送った時刻
  （`useSession` の `lastSentAt`。コマンドを送る口で拾う）・動きを減らす設定・中断（記録の `turn-interrupted`。`turn` の `ending` は中断を完了と同じ `ended` に畳むので見分けられない）。
  バックグラウンドの作業を待つあいだは歩き、**跳ねるのはバックグラウンドの作業が残っていない完了の直後だけ**。中断は呼吸。
  祝うの窓は 1.3 秒（跳ねるは 0.7 秒）。動きを減らす設定では `celebrate` を返さず `success` のままにする。
  祝光は終わり方のエフェクト `stars`（`<Manpu>`。立ち絵とは別の要素）が描く。祝光の全部品（明るみ・光の輪・光の筋・光の星・花吹雪）は左の列の領域で切る箱に入れ、領域の外へ出さない。色は theme.css の `--manpu-*` から引く
  失敗の翳り `shock` は、色を抜く層と縁を暗くする層を、立ち絵の画を `mask` にして `<Portrait>` の中に置き（立ち絵の動き〔びくっ〕に付いて動く。周りの画面は暗くしない）、落ちる欠片4つだけを `<Manpu>` が描く
- **セリフが届いた瞬間に、表情に合った立ち絵の1回の動きと吹き出しの出方を掛ける**（対応は `SPEECH_ARRIVALS`）。
  掛けるのは、画面が開いているあいだに、いちばん新しいやり取りの声（流れのセリフ・反応の行・定位置の声）が1件増えたときだけ。
  数えは `useSpeechArrival` が `useSession` の購読で持ち、迎えの挨拶は出した時点で1件に数える。
  復元・畳みを開いたとき・開いた直後・雑談・動きを減らす設定では掛けない。
  吹き出しの出方は従っているセリフ1件に `data-arrival` で渡す。

  | 表情               | 立ち絵の動き           | 吹き出しの出方       |
  | ------------------ | ---------------------- | -------------------- |
  | `default`          | うなずく（`nod`）      | 弾む（`pop`）        |
  | `thinking`         | 身を乗り出す（`lean`） | ゆっくり（`ease`）   |
  | `proud`・`excited` | 跳ねる（`success`）    | ふくらむ（`swell`）  |
  | `flustered`        | びくっ（`failure`）    | 震える（`shake`）    |
  | `curious`          | 首をかしげる（`tilt`） | ゆっくり（`ease`）   |
  | `sad`・`bored`     | 沈む（`sink`）         | 上から沈む（`sink`） |
  | `serious`          | 動かない               | すっと（`snap`）     |

- **ターンが失敗で終わったときも「失敗でびくっ」にし、「完了の反応」は出さない**（材料は `turn` の
  `finished` の `ending`）。びくっのあとに跳ねると失敗を喜んで見える。**表情は変えない**（表情の源は
  `speak` だけ。`docs/requirements.md` 4.3）——動きは矩形の位置だけなのでこの原則に触れない
- **`<Portrait>` の動きは領域の外へ出さない。**（祝光も左の列の領域の中で切る。）**レポートの上に出てよいのはミニ立ち絵だけ**
  （`docs/requirements.md` 4.3）で、メインビュー側の別の部品が矩形を描く `components/frame/portrait.tsx` を
  共有する（「1枚の矩形しか動かさない」原則は崩れない）
- 動きを減らす設定（OS の `prefers-reduced-motion: reduce` と歯車の「動き」）を尊重する（`src/browser/styles/reduced-motion.css`）
- 動きは CSS の `@keyframes` と `transform` で足りる。**`<canvas>` もアニメーションの
  ライブラリも要らない**（矩形しか動かさないため）
