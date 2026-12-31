# ブラウザ側: 組み立てと見た目

ステータス: **正典**。入口は `docs/architecture/browser.md`（ブラウザ側の全体）。

責務: ブラウザ側（`src/browser/`）の重いライブラリの読み方・CSS・`components/ui/` の部品の作法。
読む時: ライブラリの読み込み・CSS・共有部品を足す・直すとき。
直す時: ブラウザ側の組み立て・CSS の配置先・共有部品の作法を変えたとき。

## browser

### 重いライブラリ

| もの                                                               | 読み方                                                                                        | 配置先              |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------- |
| React・react-markdown 一式・`ws`（ブラウザ側は標準の `WebSocket`） | `vite build` が npm から束ねる                                                                | `node_modules`      |
| highlight.js                                                       | `rehype-highlight`（`lowlight` の common 言語）を束ねる。テーマ CSS だけ `/vendor/` で配る    | 束ねる / `/vendor/` |
| mermaid（5.3MB）・Chart.js                                         | **束ねず `/vendor/` で配る**。`MermaidBlock` / `ChartBlock` が `useEffect` で描く（下の段落） | `/vendor/`          |

**Chart.js はその図がビューポートの少し手前に見えたときだけ `<script>` で読み、mermaid は図が現れたら手すきに読み込みだけ先に済ませて、描くのはビューポートの少し手前に見えてから。** Chart.js のグラフは、同じ中身の再描画では作り直さない。このタブで描いたことのある中身は、確定版への入れ替わりや、ほかの画面から戻ったときに作り直しても、伸びる動きを付けない。mermaid は同じソースの図の SVG を覚え、描き直さない。描き終わるまで、ソースから見積もった高さの枠に「図を描いています」を出す。

`/vendor/<name>` が返すのは `node_modules` の実ファイル（`src/server/view-server/adapter/vendor-asset.ts`）で、
**CDN からは読まない**。

`vite build` の出力は入口の `ui.js` と、**`import()` で分けたチャンク**。
Markdown を描く経路は2つあり、どちらも `import()` で読む。

| チャンク                     | 中身                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `markdown-renderer.js`       | レポートの描画（`renderer/markdown-renderer.tsx` から先の rehype 一式・highlight.js・図とグラフの部品）            |
| `task-body.js`               | タスクの本文の描画（`task-body.tsx` と ID の自動リンク）                                                           |
| `markdown-editor-surface.js` | 入力欄のマークダウンエディタ（CodeMirror 6 一式）                                                                  |
| `character.js` ほか2つ       | 会話以外の3画面（`token-usage.js`・`achievement.js`）                                                              |
| `lib.js`・`session.js` ほか  | 複数のチャンクが共に読むモジュール（組み立てが括り出して名付ける）。`lib.js` は Markdown 2つの react-markdown 一式 |

CSS は分けず1本。サーバは起動時にすべてメモリに読み、`/assets/` で**組み立てた名前の一覧にある名前だけ**を
配る（要求のパスからファイルを組み立てない）。入口の名前は配る URL と同じにする（チャンクは入口を `./ui.js` で
import するので、食い違うと入口を別のモジュールとして読み React が2つ動く）。

- 使い手は Markdown の部品の入口 `markdown.tsx`（`<Report>`・お伺いと質問の記録の preview）と `deferred-task-body.tsx`
  （タスクのモーダルの詳細・サイドシート）を使い、描画一式の `renderer/markdown-renderer.tsx`・`task-body.tsx` を直接
  import しない（すると一式が入口に戻る）。読み込みの状態の持ち方は2つとも `stores/deferred-module.ts` の `deferredModule`。
  外から引く入口の `markdown.tsx` が遅延読み込みの側で、描画一式は中の `renderer/` に入るので、描画一式を外から直に
  import すると部品の境界の検査（`test/architecture/browser-box.test.ts` の `componentBoundaryViolations`）が落とし、入口から
  `renderer/` を再エクスポートすると再エクスポートの検査が落とす
- 読み込みは `main.tsx` が最初の描画の前に `loadMarkdown()`・`loadTaskBody()` で1回ずつ起こし、済んだことを zustand の
  store に持つ。読み終わっていれば同じ描画で本体を出し、まだなら高さを持たない空の器に `aria-busy="true"` を出す。
  ブラウザは同じ URL の `import()` の失敗を覚えていて取り直さないので、読めなかったら本文を字のまま出して
  `aria-busy` を出さず、回復はページの読み直しに任せる
- マークダウンエディタは面が `markdown` になったとき `deferred-markdown-surface.tsx` が読む。読み終わるまでは、
  書式の行と同じ高さの空きを上に置いた素の `<textarea>` を出し、フォーカスがあれば替わったあとへ引き継ぐ。
  3画面は `layout.tsx` が `deferredScreen` で包み、開いたときに読む。
  読み込み中は `aria-busy="true"` の空の器、読めなければ `<ScreenBoundary>` の「読み込み直す」
- **`React.lazy` と `Suspense` は使わない。** `lazy` は読み終わっていても最初の1回は必ず suspend し、
  store の更新（同期の lane）では fallback をその場でコミットする。React 19 は fallback から本体への
  差し替えを `setTimeout` で 300ms 間引くので、最初のレポートが 300ms 遅れ、時計を止めた E2E では眠ったままになる

### CSS

**CSS Modules（`*.module.css`）を部品と同居させる。** 配置先は **class ごとに、読み手すべてを含む
いちばん近い箱**（`docs/architecture/directory.md`「ページの形」の表と同じ決め方）。**1つの部品（と中の子部品）だけが
読む class は部品の隣の `<部品>.module.css`** に置き、**container / presenter か2つ以上の部品が読む class
だけ**を領域・機能・ページの1枚（`<領域>/<領域>.module.css`・`features/<機能>/<機能>.module.css`・
`<ページ>.module.css`）に置く。部品が平たく並ぶ `components/`（`features/<機能>/components/` など）でも、
部品の `.tsx` の隣に同じ名前で置く（container / presenter の対は対の名前）。自分の見た目を持つ共有部品も
隣に置く（`components/frame/portrait.module.css`）。**tsukumo が書くグローバルな CSS は `styles/layer-order.css`（層の順の宣言だけ）・`styles/theme.css`（`fade-in`）・`styles/page-base.css`・`ui/spinner/spinner.css`（`spinner-turn`）の4つと、
TS の文字列で持つ会話の画面の印刷の規則（`features/report/conversation-print.ts` の `CONVERSATION_PRINT_CSS`。`MainView` が `<style href precedence>` で1回差し、選択子はどれも `data-print` の印の下に限る）と、
mermaid の図の色の画面での固定（`features/report/renderer/mermaid-theme.ts` が head に1つ持つ `<style>`。`@media screen` の `body pre.mermaid-figure svg` だけに当て、図の中のトークンを描いたときの hex に留める）だけ**
（Astryx の `astryx.css` と組み立て済みのテーマの CSS を除く）で、
`theme.css` はトークン（`:root`）を持ち、`page-base.css` は `body`・狭い画面の `@media`・`@font-face` と、`@layer tsukumo-base` に入れた要素への規則
（フォーム部品の書体・フォーカスの輪・リンク・見出しと段落の既定の打ち消し）を持つ。層の順は `reset`・`tsukumo-base`・`astryx-base`・`astryx-theme` で、
層なしの CSS（トークン・`*.module.css`）はどの層にも勝つ。共有する `@keyframes` は CSS Modules が名前を付け替えるので、名前ごと `var()`（`--fade-in-name`・`--spinner-animation`）で渡す。
**16進の色を書いてよいのもそこだけ**（`docs/architecture/screen-design.md` 13.2）。同居に移した理由は `docs/history/decision.md`
「design.md 6.6 CSS（機能と同居させる形に移した理由）」。

**選択子で結ばれた class（`.a .b`・`.a > .b`・`.a.b`・`.a:has(.b)`）は1つのファイルに置き、結ばれた class の
読み手を合わせて配置先を決める**（CSS Modules はファイルごとに名前を変えるので、別のファイルの class を
選択子で指せない）。1つの要素に付く別のファイルの class どうしが同じ property を書くときも、勝ち負けが
読み込み順で決まらないよう、親の class から書いて詳細度で勝たせるか、同じファイルに置く。部品が自分の1枚と
共有の1枚を両方読むときは、自分のものを `styles`、共有の1枚を `<箱の名前>Styles`（`taskBoardStyles` など）で
import する。

class 名は用語集の語（`balloon` / `portrait` / `work-strip` など）を**そのまま**保ち、部品からは
`styles["character-region"]` と引く（キャメルケースへ変換しない）。実際に DOM へ付く名前は
**組み立てのたびにハッシュ化される**ので、外から要素を指す手がかりが要るところは `data-*` を持つ
（4領域の `data-region`。`scripts/capture/capture-view.ts` が使う）。

**`styles["..."]` の型は、CSS に書いた class 名ごとに生成した型宣言から来る**（`happy-css-modules` が
`dist/css-module-type/` に書き、`tsconfig.base.json` の `rootDirs` で隣にあるものとして解決させる。部品の隣に
置かないのは、ページと部品の直下に置けるファイルが決まっているため）。CSS に無い名前は型エラーになり、
ある名前は `string` で届くので `?? ""` で受けない。

**余白は役割の名前のトークンを引く。** 部品の CSS は `theme.css` の意味のトークン（`--inset-control`・`--inset-card`・`--stack-*`・`--inline-*`・`--gutter-*`）を読み、生の尺度（`--space-*`）を直接引くのは意味のトークンの定義と、部品の局所のつまみ（`--region-padding` など）だけにする。
役割ごとの値の組み直しと狭い画面の差し替えを `theme.css` の1か所で済ませるため。この規則は新しく書く宣言と直す宣言に掛かる。既存の宣言は、触るときに順に意味のトークンへ寄せ、役割に当たる意味のトークンが無い宣言は生の尺度のまま残してよい。

**どの意味のトークンを引くかは、間に挟まれる2つの関係の強さで決める。** 近いものほど関係が強く見えるので（近接の原則。<https://atlassian.design/foundations/spacing>）、関係が弱いほど広い段を引く。

| 関係の強さ     | 例（会話画面）                             | 縦の間            | 横の間             | 内側の余白                         | 値         |
| -------------- | ------------------------------------------ | ----------------- | ------------------ | ---------------------------------- | ---------- |
| 字とアイコン   | ボタンの印と字、札の顔の絵と理由           | `--stack-tight`   | `--inline-tight`   | —                                  | 4px        |
| 部品の中の項目 | 札の頭・題・理由・足の行、札の頭の番号と印 | `--stack-block`   | `--inline-control` | `--inset-control`（8px 12px）      | 8px        |
| 同じ塊の項目   | 始め方の札どうし                           | `--stack-group`   | `--inline-group`   | `--inset-card`（12px 16px）        | 16px       |
| 塊と塊         | 案内の文と札の一覧、札の一覧とほかの始め方 | `--stack-section` | —                  | —                                  | 24px       |
| 画面の区画     | 領域の縁、ページの縁                       | —                 | —                  | `--gutter-region`・`--gutter-page` | 12px・16px |

**部品の内側の余白は、その部品と隣の部品の間以下にする**（内≦外）。内側が外の間より広いと、部品の中身より隣の部品のほうが近く見え、どこまでが1つの部品か読めなくなる。札なら、札の内側（`--inset-card`）を札どうしの間（`--stack-group`・`--inline-group`）以下にし、札の中の行の間（`--stack-block`）を札の内側以下にする。
内≦外は標準ではなく経験則で、次の場面は内側が外の間より広くてよい。

- 枠と地で縁がはっきり見える操作子（ボタン・入力欄・切り替え）。押せる的の大きさのために内側を取り、並べた間は `--inline-control` のまま狭くてよい
- 画面の区画。区画どうしは枠・罫・地の違いで分かれるので、間を空けずに接してよく、区画の内側の縁（`--gutter-*`）は外の間より広くなる
- 狭い画面で縦の高さが足りず、内側と間を同じ割合で詰められないとき。詰めた宣言の隣のコメントに、収めたい高さを書く

**Tailwind には移らない**（`theme.css` のトークンと `docs/architecture/screen-design.md` のトークンの節を作り直す
ことに見合う困りごとが無い）。

**機能をまたいで見た目が要るときは className を渡す**（CSS の選択子で他の機能の class を
指さない）。`<Portrait>` が例で、立ち絵そのものの中身と動きは `components/frame/portrait.module.css`、
**どこにどれだけの大きさで置くか**は呼び出し側が `className` で足す。打ち消しは**親の class から**書いて
（`.character-layout .portrait`）、読み込み順ではなく詳細度で勝たせる。

**既存の規則を `@container`・`@media` などの条件つきで上書きしたら、上書きした宣言を先に列挙し、戻す側（条件が外れる側）にも同じ数を書く。**
上書きは1つ書くたびに戻しが要るのに、戻す側は見た目が崩れても気づきにくく、戻し忘れはレビューまで残る。
例: 縦に並ぶ規則を横の並びで上書きしたとき、`li + li` の `margin-top`・`box-sizing`・`align-items` の3宣言のうち
`margin-top` だけを戻し、残り2つはレビューで2回に分けて見つかった。

**描画側が知っている状態は `:has()` で調べず、描く部品が印の class を付ける。** `:has()` の書き方によっては、要素が1つ増えるだけでブラウザが画面のほぼ全体の見た目を計算し直す。
次の形は書かない。

- どの要素にも当たる `:has()`: 裸の `:has(> .note)`（`:is()` の中も同じ）・`body:has(…) *`
- 当てる先をタグでも class でも名指さない形: `.a:has(> .b) > *`・`[data-region]:has(+ .b)`・`[class*="a"]:has(…)`

1つでは広がらず、2つの形がそろって初めて広がる組もあるので、1つ足して軽いままでも安全とは言えない。
置き換えは次の順に選ぶ。

1. 条件を外しても結果が変わらないなら `:has()` を消す
2. 部品が答えを知っているなら、その部品が class を付ける（`CodeBlock` の `has-line-action`、スライドの `report-slide-pointed`）。DOM を後から走査して付けない
3. 値の違いだけなら、値を差す側が打ち消しの値も差す（ぼかし 0 の `--panel-filter-user`）
4. どれも当たらず `:has()` を残すなら、当てる先をタグか class で並べて名指す（用語の注と出典の番号の `:is(p, li, …):has(…)`）

作業の行の追加で計算し直す要素の数は、E2E の `test/e2e/style-recalculation.test.ts` が実ブラウザで数える。
この場面はレポートを持たないので、レポートの CSS に `:has()` を足したときは、過去のレポートが並ぶ会話で `UpdateLayoutTree` の `elementCount` を測る。

**テストの中では class 名が CSS に書いた綴りのまま届く**（`vitest.config.ts` の
`css.modules.classNameStrategy: "non-scoped"`）。Vite の既定の CSS Modules の変換はブラウザに出す
実際の名前と同じハッシュ付きの名前を生成するので、これが無いと部品テストが綴りで引けない。
CSS に無い名前は `undefined` のままなので、**綴りを間違えるとテストで落ちる**。

**customizable select（`appearance: base-select`）の落とし穴**（先例は `features/run-setting/run-setting-select.module.css`）：

- `::picker(select)` に `display` を無条件に書くと、閉じたときのブラウザ既定の `display: none` が
  上書きされ、閉じたときのボタンの上に一覧が残って隣のボタンのクリックを塞ぐ。**`display` は `:popover-open` の中だけに書く**
- `<option>` に手で `aria-selected` を付けると、↑↓ で動いても Enter で値が確定しない。
  **選ばれた行の見た目は `:checked` で当てる**
- `position-area` を指定しないと、ビューポートの右端に近いボタンの一覧がビューポートの外へはみ出る。
  **`position-area: bottom span-left` で左へ吊り、`margin` でビューポートの縁から離す**。柱の中など吊る向きが
  違うボタンは、修飾子の class で上書きする

**押せる要素（`button`・`a`・`summary` など）を足す・直すときは、高さも幅も 24px 以上にする**（約束は `docs/architecture/screen-design/layout.md` 13.4 の「押せるものは 24x24 以上」。実ブラウザで測らないと分からず単体では拾えないので、守っているのは E2E の `test/e2e/target-size.test.ts`）。足したら `pnpm run test:e2e test/e2e/target-size.test.ts` を単独で流してから全件へ進む。

### `components/ui/` の部品（variant の作法と一覧）

**語彙を持たない部品は、見た目の違いを variant（props の文字列リテラルの合併型）で表し**、呼び出しを
読めば見た目が分かる形にする。**部品が持つ見た目は `theme.css` のトークンと、ここで決めた段だけ。**
置くかどうかは**tsukumo の語彙を持たないか**だけで決め、読み手の数は問わない（「引き金は逆にも引く」の
検査は掛けない）。**`components/ui/` はストアを読めない**。

- **variant 部品**（`Text` / `Heading` / `Stack`（と `VStack` / `HStack`）/ `Button` / `Dialog`）は見た目を
  部品が持つ。`Select`・`TextField`・`Field` は Astryx の部品に替えてあり、見た目は Astryx のもの。
  `Select`（`Selector`。開く口は `combobox`、選択肢は `option`）と `TextField`（`TextInput`・`TextArea`）は
  variant を持たず、寸法・余白は呼び出し側が `className` で渡す。`Field`（名札・入力欄・ヒントを縦に積む欄）は
  `id` を名札の `htmlFor`（Astryx の `inputID`）に渡して入力欄（`TextField` を `children` で受ける）と結ぶ。
  `variant` の `form`・`confirm` の字の違いは見た目だけの区別なので Astryx の見た目に任せる。名札だけは字の段を
  Astryx のまま 600・`ink` に上げ、`ink-quiet` のヒントと太さ・色の両方で分ける。ヒントの無い欄は
  `hint` に `undefined` を渡す。**差し込み部分を持つ部品**
  （`BottomSheet`。狭い画面の板）は面の形と閉じ方を部品が持ち、頭・中・下端は props の `ReactNode` で受ける。
  `Menu`（「…」のボタンから開く操作の一覧）は開閉・キーボード・位置・顔を部品が持ち、行（名前・`danger` の顔・
  押せない・前の区切り・選んだときの処理）は props で受ける
- **1つの prop が1つの軸**。1つの property に写る軸は**値の名前をトークン名そのままにする**
  （`size: "secondary"` → `--font-secondary`）。**複数の property の束（ボタンの顔）は、使っている
  組み合わせごとに1つの値にする**（軸を掛け合わせると CSS の無い組み合わせが型の上で選べてしまう）
- 合併型 → class の対応表は **`satisfies Record<合併型, string | undefined>` で全域を検査する**。
  値 `"inherit"` は class を付けない。**props はすべて必須**（既定値を持たず、呼び出しを読めば見た目が
  全部分かる）。**値を足すのは使う箇所が出たときだけ**で、トークンに無い値が要るなら先に
  `docs/architecture/screen-design.md` の段を直す
- **上書きは `className` の1つ**。**部品の CSS で `:where()` の外に書いた property は部品のもの**で、
  呼び出し側は同じ property を書かない。呼び出し側に譲る既定（`margin: 0` など）は `:where()` の中に書く
  （詳細度0なので読み込み順に関係なく呼び出し側が勝つ。`theme.css` の要素への規則は `tsukumo-base`
  の層に入れてあるので、層なしの `:where()` の既定にも負ける）。呼び出し側が渡すのは**置き方**と**語彙に無い見た目**だけ。**`className` に渡すのは
  `styles["…"]`（2枚読むときは `<箱の名前>Styles["…"]`）の字面だけ**で、重なりは `test/architecture/style.test.ts`「components/ui/ の部品の className」が見る
- **画面固有の値を持つもの（`--usage-*`・`--diary-gold-*`）は部品を使わず、機能の CSS のまま残す**
  （部品の語彙と画面の語彙が1つの要素の上で競る）。ただし一覧の行の `RowButton` は、呼ぶ側の `className` が
  画面固有の地（しおりの行の `--diary-gold`）を持ってよい（部品の持ち物は触れたときの層と輪だけで、property が
  重ならない。ADR 0172）。**段に乗らない値も丸めない**——部品に置き換えても
  画面の見た目は変えないのが既定で、丸めると決めたら変わる画面を目視で確かめる
- **汎用の `as` は持たない**（`href` のような要素固有の属性が型から外れる）。要素を選ぶのは閉じた合併型の
  prop（`Heading` の `level`・`Stack` の `element`）だけ。`Stack` は `data-*` とイベントの props を持たない
- **Text と Heading の境目**: 見出しの意味は `level` で持つ。対応表は
  `ui/text/` の1つを読む（二重に持たない）。`<h*>` でない「見出しに見える字」は `Heading` にしない
- **Astryx に替えた部品**（`Text`・`Heading`・`Field`・`TextField`・`Select` など）は、tsukumo の props を Astryx の props へ写す対応表を
  `satisfies Record<合併型, …>` で縛って部品の1か所に置く。Astryx に口が無い意味の区別（`Text` の
  `state-*` の色）は、テーマの `components`（`ui/theme-root/tsukumo-component-override.ts`）と型の拡張で足し、
  見た目だけの区別は落とす（`Heading` は `size` を持たず、字の段は `level` が決める）。単体テストは付く class でなく、
  Astryx が出す `data-*`（`data-color`・`data-level` など）で配線を見る
- **`VStack` / `HStack`** は向きの決まった並べで、向きを値で切り替える箇所だけ `Stack` を直接使う
- **`Button`**: 押せないは **`aria-disabled` の1通り**。押せないときの見た目は既定で透かし、字や地を
  沈める顔が要るときは**押せないときの顔ごと variant の1つの値にする**（押せないを別の prop の軸にしない）。**押せる行と、押す面が中身の器そのもの**
  （一覧の行・暦の日・吹き出しのように、中身そのものを押すもの）は `Button` にしない。一覧の行は `RowButton` で描き
  （部品が持つのは触れたときの地と内側の輪、押せない・戻り先・開閉の aria で、状態の見た目は呼ぶ側の `className` が
  `aria-*`・`data-*` の属性選択子で当てる。ADR 0172。まだ寄せていない一覧の行だけは素の `<button>` のまま）、暦の日・吹き出しは素の `<button>` のまま。文の中の字のリンクは `text-link`、枠で区切るボタン（タスクの ID を含む）は
  `outline`、畳みの見出しは `fold-head`、件数つきの絞り込みは `ghost` の variant で `Button` にする
  （variant ごとの見た目と `className` の分担は ADR 0170 論点 2。押された状態を持つときは、`Button` が variant の名前を `data-button-variant` で渡し、
  テーマが同じ見た目を当てる）
- **待ちの見せ方**: 短い操作は `Spinner`（回転）、一覧の読み込みは `Skeleton`（明滅）、遅延読み込みの本体は `aria-busy="true"` の空の器
- **バッジ（Badge / Chip）・`<details>`・地の段を持つ箱（Card / Surface）は部品にしない**（箱の値が配置先
  ごとに違い、値を全部 `className` で渡すことになる。1つずつの理由は `docs/history/decision.md`
  「design.md 2. 全体構成 / `components/ui/` の部品（採らなかった部品）」）
- テストは `test/browser/components/ui/<部品>/<部品>.test.tsx` で、variant の値 → 付く class・描く要素・
  振る舞いまで。**対応表は全行を写さず、軸ごとに1つの値で配線だけを見る**（表の全域は `satisfies`、
  class の綴りは CSS の型宣言が守る）。**E2E の期待値に出る属性（`aria-*`・`type`）の受け渡しは単体で
  重ねない**。**色や寸法が効いているか（絵）は守らない**（置き換えのたびに目視で確かめる）
- **部品の振る舞いは呼び手の単体でなぞらない**。`Button` の押せないときに `onClick` を呼ばない・
  ネイティブの `disabled` を持たずフォーカスが残る、`Dialog` の `open`・Esc・backdrop・中のクリックは
  部品のテストが持つ。呼び手の単体が見るのは、押せない条件（`aria-disabled`）と `onClose` の配線を
  1つずつだけ
