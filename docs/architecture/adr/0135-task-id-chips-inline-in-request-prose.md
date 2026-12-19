# 依頼の文の途中のタスクID は地の文に残してその場で押せる札にし、見出しの下のタスクの札は ID だけの依頼に限る（2026-12-16）

ステータス: 採用

**依頼の全文（`RequestBlock`）は、依頼の文の中のタスクID を地の文から抜かない。読めているタスクの一覧にある ID は、地の文の中のその位置で札の見た目にし、押すとタスクのモーダルをそのタスクを選んだ状態で開き、マウスを乗せると ID と題のツールチップを出す。見出しの下のタスクの札（ID＋題）は、コマンドと箱を除いた残りが一覧にある ID と空白だけの依頼（`/next-task T-1` の形）のときだけ出す。判定は区切った結果だけで決まる機械的な規則にし、`requestChips` の戻り値を「札の列」と「地の文」の判別合併型に改める。押す口は `<button>` ではなく、文の中で inline のまま収まる `role="button"` の `span` にする。狭い画面ではツールチップを出さず、題は札を押して開くモーダルで読む。「全文」で開いた表示は今のまま元の文面を字で出す。**

見本は `docs/history/mockup/request-task-id-2026-12-16/compare.html`（今・案A・案B・案C を、同じ3つの依頼で 1400 幅と 390 幅に並べた）。場面は `scene.html?plan=<now|a|b|c>&w=<wide|narrow>`。

この ADR は、ADR 0100「決めたこと」の ② 依頼のうち「札（コマンド・タスクID）は吹き出しの上に右寄せ」を改める。実装は後続のタスクが行い、この ADR に書く識別子（`RequestProseSegment`・`kind` の値）は予定。

## 何が困っていたか

- `requestChips`（`src/browser/components/page/conversation/components/main-view/domain/request-chip-split.ts`）は、一覧にある語を空文字列に置き換え、2つ以上続く空白を1つに詰める。描画（同じ階層の `request-block.tsx`）は見出しの下に札、本文に残りの `prose` を出す
- ID が文の一部だと、残りの地の文が日本語として壊れる。「逆に T-12 とかぶるかもしれないけど」は「逆に とかぶるかもしれないけど」になり、上の札と見比べないと意味が取れない
- ID が文の頭にあっても壊れる。「T-1 の続き。T-2 と T-3 の見本を見比べて」は「の続き。 と の見本を見比べて」になる
- 狭い画面（390 幅）では、ID が3件ある依頼の札（ID＋題）が吹き出しの上に3段積まれ、吹き出しを押し下げる（見本 `now-narrow.png`）

## 利用者が決めたこと（2026-12-16）

次の項は蒸し返さない。

- 案A「地の文の中で札にする」を採る。見出しの下の札の列からタスクを外し、地の文の ID をその場で札の見た目にする。題はマウスを乗せるとツールチップで出し、押すとタスクの詳細を開く
- 地の文が ID と空白だけになる依頼は、今と同じ札の列（ID＋題）を出す
- URL・パスの一部の ID は今どおり字のまま
- 依頼の文の全文（「全文」で開く表示）は今のまま元の文面を出す
- 案は見本で並べて選ぶ。案B・案C は見本を見たうえで退けた（採らなかった案の表）

## 前提の裏取り

| 前提                                                                 | 確かめた場所                                                                                                                                              | 結果                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 今の抜き方                                                           | `request-chip-split.ts` の `requestChips`                                                                                                                 | 語の切り出し（`WORD`）のうち一覧にあるもの（大文字小文字を無視）を空文字列にし、書き換えた行だけ `[ \t]{2,}` を1つに詰めて前後を削る。前後が `/`・`:`・`#`・`?`・`=` に接する語は抜かない                |
| 今の札は押せない                                                     | `request-block.tsx` の `Chip`                                                                                                                             | `span` で、押す口も題のツールチップも無い。題は札の列の隣の札（`is-summary`）でだけ読める                                                                                                                |
| タスクのモーダルを、特定のタスクを選んで開く口がある                 | `src/browser/stores/task-board-request.ts` の `useTaskBoardRequest`                                                                                       | `openTask(id, query)` が `{ kind: "task", id }` を選んで開き、開いた時点のフォーカスを閉じたあとの戻り先に覚える                                                                                         |
| 押すとタスクを開く ID の前例                                         | `src/browser/components/page/conversation/components/main-view/report-head.tsx` の `TaskId`                                                               | 一覧にあれば `button`（`aria-haspopup="dialog"`）で `focusPressedOpener` のあと `openTask(listedId, "")`、無ければ字だけ                                                                                 |
| ツールチップ付きの押す口の前例                                       | `src/browser/components/frame/screen-nav/components/screen-nav-session-tag.tsx`                                                                           | `Tooltip`（`placement="below"`）の子に `button`、押すと `focusPressedOpener` のあと開く                                                                                                                  |
| ツールチップは今のラッパー部品で足りる                               | `src/browser/components/ui/tooltip/tooltip.tsx`                                                                                                           | Astryx の `Tooltip` を `content`・`placement`・`isEnabled`・`onOpenChange` で包む。中身に任意の要素を置ける                                                                                              |
| Astryx の `Tooltip` は要素の子を `display: contents` の `div` で包む | `node_modules/@astryxdesign/core/src/Tooltip/Tooltip.tsx`（0.7.19）の要素の子の分岐                                                                       | 一致。`<p>` の中に `<div>` が入り、HTML の内容モデルとして不正になる。React が開発時に入れ子の警告を出すかは実行で確かめていない                                                                         |
| タッチのタップはツールチップを開かない                               | 同じファイルの `touchTrigger` と `node_modules/@astryxdesign/core/src/Layer/useTouchTrigger.ts` の `isActionTrigger`                                      | 既定は `auto`。口が自分の動作を持つときは、タップは口の動作になり、ツールチップは開かない。動作を持つかは role が tag より優先で、`role="button"` の `span` も動作を持つ口に数える                       |
| 押せる的の下限と、文の中の例外                                       | `docs/architecture/screen-design/layout.md` の「押せるものは 24x24 以上」と `test/e2e/readability-scan.ts` の `scanReadability`                           | 押せるものは 24x24 以上で、文中リンクは除く。走査が除くのは、計算値の `display` が `inline` の `<a>` と `role="button"` の要素だけ                                                                       |
| `<button>` は文の中でも inline にならない                            | ヘッドレスの Chromium（リポジトリの `playwright-core`）で、390 幅・14px／行の高さ 20px の2行の地の文に `T-12` の札を入れて測った                          | `display: inline` を指定しても計算値は `inline-block`。12.5px の等幅で高さ 16px なので、走査の例外に入らず 24px の下限で落ちる。`line-height` を地の文から継ぐと、地の文が 40px から 42px に伸びる       |
| `role="button"` の `span` は inline のまま収まる                     | 同じ測り方                                                                                                                                                | 計算値は `inline`、高さ 16px。`line-height` を継ぐと地の文が 40px から 41px に伸び、`line-height: 1` なら 40px のまま                                                                                    |
| `role="button"` の押す口の前例                                       | `src/browser/components/frame/portrait.tsx` の `press`、`src/browser/components/page/conversation/components/stream-row/stream-row.tsx` の `StreamSpeech` | 立ち絵は `role="button"`・`tabIndex=0` で Enter と Space でも押せる。セリフの行は、`<button>` の中の字をドラッグで選べない（実機の Chrome で確認したと注にある）ので `role="button"` の `div` にしている |
| ツールチップは地の文の切り詰めに切られない                           | `node_modules/@astryxdesign/core/src/Layer/useLayer.tsx`                                                                                                  | 層は Popover API（`showPopover`）で最上位の層に出る。地の文の `overflow: hidden` の外に描かれる                                                                                                          |
| 字だけの始め方の文がある                                             | `src/shared/recommendation/recommendation-order.ts`                                                                                                       | スキルが未設定なら「タスク <ID> を進めて。」、設定済みなら「/<スキル> <ID>」を依頼の文にする                                                                                                             |
| 区切りの列を連ねると元に戻る不変条件の前例                           | `src/shared/report/inline-mark.ts` の `parseInlineMarks`                                                                                                  | 「各要素の文字を連ねると入力に戻る」を持つ                                                                                                                                                               |
| 狭い画面の押せる大きさ                                               | `docs/architecture/screen-design/narrow-screen.md` の「押せる大きさ」                                                                                     | 「押せる大きさはすべて 40〜44」。見た目を変えずに押す範囲を広げる前例は `dispatch/form/composer.css`・`dispatch/form/turn-status.css` の透明な `::after`                                                 |
| 今の地の文の切り詰め                                                 | `src/browser/components/page/conversation/components/main-view/turn-card/request-block.css` の `.request-lines`                                           | 広い画面は10行、狭い画面は2行で `line-clamp`                                                                                                                                                             |

## 決めたこと

### 論点 1: `requestChips` の戻り値の形

**採る: 頭（コマンド・箱）と、残りの判別合併型に分ける。**

```ts
export type RequestProseSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "task"; readonly text: string; readonly task: RequestChipTask }

export type RequestChips = {
  readonly command?: string
  readonly mapBox?: MapBoxBadgeValue
} & (
  | { readonly kind: "task-chips"; readonly tasks: readonly RequestChipTask[] }
  | { readonly kind: "prose"; readonly segments: readonly RequestProseSegment[] }
)
```

- `task-chips`: コマンドと箱を除いた残りが、一覧にあるタスクID（URL・パスの一部でないもの）と空白だけ。残りが空の依頼（コマンドだけ・画像だけ）もここに入る。`tasks` は初出の順で、重複を除く
- `prose`: 残りに ID と空白以外の字が1字でもある。`segments` の `text` を連ねると、コマンドと箱を除いた元の地の文（前後の空行を落とし、行は `\n` でつなぐ）に戻る。空白を詰める今の処理は外す
- 一覧にある ID は、出現ごとに `task` の要素になる。`text` は書かれた字のまま（小文字の `t-1` は `t-1`）で、開く先は `task.id`（一覧の ID）
- 語の切り出し（`WORD`）・URL の隣の字（`URL_PART_NEIGHBOR`）・一覧との照合（大文字小文字を無視）は今のまま。一覧が読めていないときは ID がどれも `text` になる
- 描画は `kind` で1回だけ分かれる。「札の列があれば地の文は空」という制約を型が持つので、描画は札の列と地の文の有無を別々に問わない

### 論点 2: ID だけの依頼の判定

**採る: 区切ったあとの機械的な規則にする。`text` の要素がすべて空白だけなら `task-chips`、1つでも空白以外の字があれば `prose`。**

| 依頼の文（ID はどれも一覧にある）       | 判定         | 出る形                                          |
| --------------------------------------- | ------------ | ----------------------------------------------- |
| `/next-task T-1`                        | `task-chips` | コマンドの札と、T-1 の札（ID＋題）              |
| `T-1 T-2`                               | `task-chips` | T-1 と T-2 の札（ID＋題）                       |
| `/clear`・画像だけ                      | `task-chips` | コマンドの札か、札の列なし（タスクの札は0件）   |
| `T-1、T-2`・`T-1 と T-2`                | `prose`      | 地の文の中に T-1 と T-2 の札                    |
| `タスク T-1 を進めて。`                 | `prose`      | 地の文の中に T-1 の札。題は乗せるか押すと読める |
| `/next-task T-1 を急ぎで`               | `prose`      | コマンドの札と、地の文の中に T-1 の札           |
| `https://example.com/issues/T-1 を見て` | `prose`      | 地の文。URL の中の ID は字のまま                |
| `T-1: 直す`                             | `prose`      | 地の文の中に T-1 の札（追記 2026-12-17）        |
| `` `T-1` を見て ``                      | `prose`      | 地の文。バッククォートの中の ID は字のまま      |
| `T-1/T-2`・`T-1:34`・`host:T-1`         | `prose`      | 地の文。ID はどれも字のまま                     |

- 読点や「と」で並べた ID は、字があるので `prose` になる。句読点を空白に数える規則は足さない。どの字を数えるかの表が要り、判定の境界が増える。地の文の中の札でも ID は読め、押せば題も読める
- 判定は `requestChips` の中に閉じ、描画は `kind` を読むだけにする。境界（コマンドと ID だけ・読点で並べた ID・空・小文字）は単体テストで確かめる

### 論点 3: 押す口とツールチップ

**採る: 新しい部品は足さず、`role="button"` の `span` を `Tooltip` のラッパー部品で包む。札の列の ID の札も、地の文の札と同じ押せる部品にする。**

- 形: `<Tooltip content={ID・題・「押すとタスクを開く」} placement="below"><span role="button" tabIndex={0} aria-haspopup="dialog" onClick={focusPressedOpener のあと openTask(task.id, "")} onKeyDown={Enter と Space で同じ処理。Space は既定の送りを止める}>{segment.text}</span></Tooltip>`
- `<button>` にしないのは、文の中で inline にならないため（前提の裏取りの表）。計算値が `inline-block` なので、押せる的の走査の文中の例外に入らず、行の高さも崩しやすい。`role="button"` の `span` は inline のまま、走査と `layout.md` の文中の例外に入る。キーの受けは立ち絵（`portrait.tsx` の `press`）と同じく Enter と Space を自前で足す
- 札の列（`task-chips`）の ID の札も同じ部品にし、見た目は今の札のまま。同じ見た目の ID が、場所によって押せたり押せなかったりしないようにする。題の札（`is-summary`）は押せない字のまま
- 地の文の器を `<p>` から `<div>` に替える。Astryx の `Tooltip` が子を `div` で包むため（前提の裏取りの表）。切り詰めの検出（`useClamped`）の型も `HTMLDivElement` に合わせる
- 一覧に無い ID・URL の中の ID は札にせず、押す口も付けない

### 論点 4: 地の文の中の札の見た目

**採る: 字の背だけを塗り、行の高さを変えない。**

- 地 `--surface-accent`・字 `--accent`・書体 `--font-mono`（今の札の列の ID の札と同じ色）。字の大きさは見本どおり地の文より一段小さい等幅にする（見本は 12.5px）
- 左右の余白と角丸だけを持ち、`line-height: 1` にする。等幅の字は地の文と字の高さが違い、行の高さを地の文から継ぐと札のある行が 1px 伸びる（前提の裏取りの表の実測）。`white-space: nowrap` で ID の途中で折り返さない
- 広い画面の10行・狭い画面の2行の切り詰めは、札を含む地の文にそのまま効く

### 論点 5: 狭い画面と押せる大きさ

**採る: 題はタップで開くタスクのモーダルで読む。ツールチップはタップでは出さない。**

- `touchTrigger` は既定の `auto` のまま。タップは札の押す動作（モーダルを開く）になる。乗せる手段の無い画面で、押す前に題を読む別の口は足さない
- 地の文の中の札は吹き出しの中に並ぶ。札の列（`task-chips`）は今どおり吹き出しの上に右寄せ
- 押せる大きさ: 地の文の中の札は広げない（広げると上下の行に重なる）。WCAG 2.2 の達成基準 2.5.8 の、文の中の対象（Inline）の例外に当たる。`layout.md` の「押せるものは 24x24 以上」と `narrow-screen.md` の「押せる大きさはすべて 40〜44」の両方の例外として書く
- 札の列の ID の札は文の中ではないので、例外に当たらない。見た目（高さ 22px）は変えず、透明な `::after` で上下に足して、押す範囲を広い画面で 24px 以上、狭い画面で 40px 以上にする

### 論点 6: 「全文」で開いた表示

**採る: 今のまま、`turnRequestLines` の字をそのまま出す。ID は札にしない。**

- 開くと札の見た目と押す口が消え、ID は字になる。畳むと札に戻る
- 全文は元の文面を確かめる表示で、地の文はもう元の文のまま読めるので、全文に札を足す要は無い

## 失うもの

- 文の途中の ID の題は、開かずには読めない。広い画面はマウスを乗せる、狭い画面は押してモーダルを開くまで見えない
- スキルが未設定のときの始め方の文（「タスク <ID> を進めて。」）は `prose` になり、見出しの下の札の列で題が見えていたのが、乗せるか押すまで見えなくなる
- 「全文」で開くと、札の見た目と押す口が消える

## 採らなかった案

| 案                                                                                          | 物差し                                                                                                                                                                                                                                                                   | 判定     |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 案B: 札の列を残し、地の文からも抜かない（ID は等幅・差し色の字）                            | 同じ ID が札と地の文の2か所に出て、同じ情報を1か所にだけ出す方針に反する。390 幅で ID が3件だと札の3段が残る                                                                                                                                                             | 採らない |
| 案C: 見出しの下の札をやめ、地の文の下に「ID 題」の注を並べる                                | 題は開かずに読めるが、ID が文と注の2か所に出る。ID が多いと注が伸び、吹き出しが縦に長くなる                                                                                                                                                                              | 採らない |
| 文の頭か ID だけの行のときだけ抜き、文の途中の ID は残す                                    | 文の頭の ID も文の一部で、抜けば「の続き。」のように壊れる（見本の依頼 ②）。どこまでを「頭」とするかがヒューリスティックになる                                                                                                                                           | 採らない |
| 押す口を `<button>` にする（`report-head.tsx` の `TaskId` と同じ）                          | 文の中でも計算値が `inline-block` で、高さ 16px が押せる的の走査の 24px の下限で落ちる。走査に `<button>` の例外を足そうにも、`display` では文の中かを見分けられない。行の高さを継ぐと地の文が伸びる。`<button>` の中からはドラッグで字を選べない（`StreamSpeech` の注） | 採らない |
| 戻り値を平らな形のまま `prose` を区切りの列に替え、`tasks` は ID だけの依頼のときだけ詰める | 描画の差分は小さい。代わりに「`tasks` が空でなければ地の文は空」という制約を型が持たず、同じ名前の `tasks` が「全部の ID」から「ID だけの依頼の ID」へ意味を変える                                                                                                       | 採らない |
| 描画の部品が区切りの列を見て、ID だけの依頼かを判定する                                     | 判定の規則が描画に散り、単体テストで境界を確かめにくい                                                                                                                                                                                                                   | 採らない |

## 見本と違う点

- 見本の狭い画面の画（`a-narrow.png`）はツールチップを出しているが、実装ではタップでツールチップは出ない（論点 5）
- 見本は札の列の ID の札を押せない今の見た目で描いた。実装は見た目を変えずに押せるようにする（論点 3）
- 見本の地の文の中の札は上下に 1px の余白を持つ `span` で描いた。実装は `line-height: 1` にして行の高さを保つ（論点 4）

## この ADR が改めるもの

| 文書                                                                             | 扱い           | 改めたあとの形                                                                                                                                             |
| -------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADR 0100 の「決めたこと」② 依頼の、札の置き場                                    | この変更で直す | ステータスを一部置き換え（→ 0135）にし、覆された決定の注を足す                                                                                             |
| `docs/architecture/screen-design/narrow-screen.md`「本文」の依頼の箇条           | 実装で直す     | タスクの札の列は地の文が ID だけのときだけ吹き出しの上に右寄せ。文の途中の ID は吹き出しの中の札                                                           |
| `docs/architecture/screen-design/narrow-screen.md` の「押せる大きさ」            | 実装で直す     | 地の文の中のタスクの札は、文の中の対象として 40px に広げない例外を足す                                                                                     |
| `docs/architecture/screen-design/layout.md` の「押せるものは 24x24 以上」        | 実装で直す     | 除くものの「文中リンク」を「文中リンクと文中の押す札（inline の `role="button"`）」にし、走査（`readability-scan.ts`）が既に除いている範囲と字面をそろえる |
| `request-chip-split.ts`・`request-block.tsx`・`request-block.css` の頭のコメント | 実装で直す     | 「札に起こした字は地の文から抜く」と札の列の説明を、論点 1・2 の形に合わせる                                                                               |

既存のずれ（この変更の前から）: `docs/architecture/display/main-view.md` の依頼の全文の項と `docs/architecture/screen-design/principle-and-type.md` の `RequestBlock` の項は、畳んだ姿を「1行」と書いていて、今の作り（広い画面10行・狭い画面2行）とずれている。この ADR では直さない。

## 追記（2026-12-17）: 末尾のコロンとバッククォート

論点 1 の「`URL_PART_NEIGHBOR` は今のまま」を、次の 2 点で改める。前提の裏取りの表の「今の抜き方」の行は当時の記録として書き換えない。

- **直後が `:` の ID**: `:` の次が空白か行末なら札にする（`T-1: 直す`）。「URL・パスの一部の ID は今どおり字のまま」という利用者の決定から導く。空白や行末の前で終わる字は URL・パスの一部にならないので、決定の範囲の外にある。`:` の次が字（`T-1:34`）、前が `:`（`host:T-1`）、`/` に接する ID（`T-1/T-2`・`://`）は今どおり字のまま。パスと ID の並びを見分ける規則は足さない。コロンは `text` に残り、`text` を連ねると元の文に戻る
- **バッククォートに接する ID**: 前か後ろが `` ` `` の ID は札にせず、字のまま残す（利用者の決定。2026-12-16）。依頼の文は Markdown として描かれないので、書き手がコードとして囲んだ字をそのまま見せる。札にすると、背のある札と前後の `` ` `` の間に隙間ができて崩れる

単体テスト（`request-chip-split.test.ts`）は、判定の表の行と1つずつ対応する。

## 追記（2026-12-19）: 題の札の顔

論点 3 の「`Tooltip` のラッパー部品で包む」と、札の中身「ID・題・「押すとタスクを開く」」を改める。

- **札はレポートの札と同じ顔にする**（利用者の決定。2026-12-19）。Astryx の `Tooltip` の顔は反転色（明るい地に暗い字）で、props でも `className` でも変えられず、暗い画面の中でレポートの用語の注の札・出典の札と別の部品に見えていた
- 札は Astryx の `HoverCard` を包む `ui/hover-card/hover-card.tsx` の `HoverCard` で出す。地・枠・角丸・影・字の段はレポートの2つの札と同じ値にする
- 中身は、頭の淡い1行「タスク · 押すと開く」と、本文のタスクの題。ID は口の札そのものに書いてあるので繰り返さない
- レポートの札の、CSS だけで本文の中に浮かせる作りは使わない。依頼の塊は流れの末尾、入力欄の真上に来ることがあり、メインビューの内側に置いた札は器の下端で切れる。`HoverCard` は最上層に出て、ビューポートに収まる側へ出る
- タップの扱い（論点 5）は変わらない。`HoverCard` の `touchTrigger` も既定の `auto` で、`role="button"` の口ではタップが口の動作になる

## 出典

- WCAG 2.2 の達成基準 2.5.8 Target Size (Minimum) の例外 Inline: https://www.w3.org/TR/WCAG22/#target-size-minimum
- Astryx 0.7.19 の `Tooltip`（`node_modules/@astryxdesign/core/src/Tooltip/Tooltip.tsx`）の `touchTrigger` の説明と、要素の子を包む分岐。動作を持つ口の判定は `node_modules/@astryxdesign/core/src/Layer/useTouchTrigger.ts` の `isActionTrigger` と `ACTION_ROLES`
- `<button>` と `role="button"` の `span` の計算値と高さ: リポジトリの `playwright-core` が起こすヘッドレスの Chromium で、架空の文に `T-12` を入れた HTML を測った（2026-12-16。測った台本はリポジトリに置いていない）

## 見直す条件

- 文の途中の ID の題を開かずに読みたいという声が続いたら、案C（地の文の下の注）を見本で比べ直す
- 読点で並べた ID だけの依頼（`T-1、T-2`）を札の列で見たいという声が続いたら、論点 2 の判定に足す字を決め直す
- Astryx の `Tooltip` が子を `div` で包まなくなったら、地の文の器を `<p>` に戻すかを決める（2026-12-19 の追記で札を `HoverCard` に替えたので、この条件は当たらない）
