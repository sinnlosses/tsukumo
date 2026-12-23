# 会話の画面の印刷は、依頼と日時の1行と、選んでいるやり取りの最終レポートだけを明るい紙に流す（2026-12-18）

ステータス: 置き換え済み（→ `docs/architecture/display/conversation-print.md`）

覆された決定:

- `docs/architecture/display/conversation-print.md`: 今の形を正典の子へ移した。決定は変えていない（全体）

**会話の画面で ⌘P（とブラウザのメニューの「プリント」）から印刷すると、紙に出るのは、依頼の1行目と日時の1行と、選んでいるやり取りの最終レポートだけになる。紙は書き出した文書の印刷と同じ明るい色で、本文の高さのまま複数のページに流れる。形は `@media print` と、紙に残す要素へ描くときに付ける静的な印（属性）だけで決まり、⌘P の keydown にも `beforeprint` にも左右されない。印刷の規則と明るい色は書き出した文書の印刷と共有の定数にし、二重に持たない。**

見本は `docs/history/mockup/conversation-print-2026-12-16/compare.html`（今の印刷の画、案A・B・C の印刷のページの画、試作の CSS `proto-print-*.css`）。言葉と見本が食い違ったら見本が勝つ。

この ADR は ADR 0073 を置き換えない。最終レポートを紙や PDF にする道筋として、ADR 0073 の「HTML で保存」した文書の印刷はそのまま残り、書き出した文書の見た目も変えない。会話の画面の印刷は、その文書の印刷と同じ紙になる。実装は後続のタスクが行う。この ADR に書く識別子 `printMark`・`reportPrintRules`・`REPORT_PRINT_LIGHT_TOKENS` は予定の名前。

## 何が困っていたか

数は疑似セッションを Playwright の Chromium と WebKit で開いて測った値（ビューポート 1400×900）。

| 場面               | エンジン | 本文の箱（`main[data-region=main]`）の scrollHeight / 表示 | A4 の PDF                                            | 紙に載るもの                                                                                                       |
| ------------------ | -------- | ---------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| report-caption     | Chromium | 2762 / 642                                                 | 背景あり・なしとも 1 ページ                          | 頭・やり取りの列・立ち絵・セリフ・入力欄・背景。本文は「架空の畳んだ表」の見出しで切れ、図の節と候補の節は載らない |
| report-caption     | WebKit   | 2763 / 642                                                 | `page.pdf` が無い（`emulateMedia` の全体の画で代用） | 文書の高さは 900 のまま。本文は 642px で切れる                                                                     |
| report-tall-figure | Chromium | 1940 / 642                                                 | 背景あり・なしとも 1 ページ                          | 縦長の図が九段目で切れる                                                                                           |
| report-tall-figure | WebKit   | 1940 / 642                                                 | 同上の代用                                           | 同上                                                                                                               |

- 文書は 900px の格子のままで、本文だけが転がる箱の中にあるので、紙には箱の見えている分しか載らない
- 画面の CSS に `@media print` の規則は1つも無かった（2場面・2エンジンで文書の styleSheets を全部たどって 0 件）。`src/` で `@media print` を持つのは `src/server/report/core/export/report-export-style.ts` の `REPORT_EXPORT_STYLE` だけ
- A4 の幅（約 794px）では狭い配置に切り替わり、右の列は柱のボタンに畳まれる。背景なしでは地は白になるが、やり取りの列のカードと立ち絵の下に灰色の矩形（影・半透明の地）が残る
- ADR 0073 は最終レポートを紙にする道筋を書き出した文書の印刷にしたが、会話の画面で ⌘P を押したときの形は決めていなかった

### ⌘P を受けられる環境

| 環境                                     | ⌘P の keydown がページに届くか   | `beforeprint`                       |
| ---------------------------------------- | -------------------------------- | ----------------------------------- |
| Playwright の Chromium（headless shell） | 届く（本文の領域と入力欄の両方） | `page.pdf` で起きる                 |
| Playwright の WebKit                     | 届く                             | 確かめられない（印刷の API が無い） |
| 実 Chrome・Safari                        | 未確認                           | 未確認                              |
| Orca・cmux のタブ                        | 未確認                           | 未確認                              |

- Playwright のキー入力はページへ直接入るので、実ブラウザでメニューの割り当てより先にページへ届くかは分からない。生きたタブには、利用者の画面を操作しないためキーを送っていない
- メニューの「プリント」から印刷すると keydown は来ない。どの環境でも必ず効くのは `@media print` だけ
- Playwright の `emulateMedia({ media: "print" })` は `beforeprint` を起こさない
- 画面は ⌘P を使っていない（Ctrl+P の候補の上移動などは `metaKey` のとき素通しにする）

## 利用者が決めたこと（2026-12-18）

次の項は蒸し返さない。

- 案A「最終レポートだけを紙に出す」を採る（見本の推奨どおり）
- 紙に残すのは、依頼の文と日時の1行と、選んでいるやり取りの最終レポート
- 紙に出さないのは、立ち絵・セリフ・入力欄・左右の列・頭・背景・進み具合の帯・作業の経過・次の一手の札・紙の頭の操作（HTML で保存・広げる）・図の「拡大」の札
- 退けたのは案B（本文の列を画面の順で流し、最後のセリフを顔の丸つきで添える）と案C（⌘P を受けて「HTML で保存」へ案内し、画面の印刷は案内の1ページだけ）。理由は下の「採らなかった案」

## 前提の裏取り

| 前提                                      | 確かめた場所                                                                                   | 結果                                                                                                                                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 画面が描くのは選んでいるやり取り1件だけ   | `src/browser/components/page/conversation/components/main-view/main-view.tsx` の `shownView`   | カード1枚。過去のやり取りは描かない                                                                                                                              |
| 最終レポートの節は1つの印で見分けられる   | `turn.tsx` の `Step`                                                                           | `section[data-report-step="final"]` で描く。作業の経過と次の一手の札はこの節の外                                                                                 |
| 部品は書き出しでの扱いを印で宣言している  | `src/browser/features/report/report-export-copy.ts` の `reportExportMark`                      | drop・controls・plain・value・term・term-list・themed-svg・fold・zoom・chart。写しの `applyMark` が読み替える                                                    |
| 書き出しの紙の印刷の規則                  | `src/server/report/core/export/report-export-style.ts` の `REPORT_EXPORT_STYLE`                | `@media print` に影・欄外注の影・畳み・拡大の札・改ページの規則。明るい色は同じファイルの `REPORT_EXPORT_LIGHT_TOKENS`                                           |
| 明るい色の値は shared の TS にある        | `src/shared/report/report-export-token.ts` の `REPORT_EXPORT_LIGHT_TOKEN_VALUES`               | 書き出しの CSS と、書き出し用に Chart を明るい側で描き直すときが同じ値を読む                                                                                     |
| 画面の CSS は書き出しへ流れる             | `src/browser/features/report/report-export-css.ts` の `reportExportCss`                        | 文書の styleSheets の全部から、写し（文書から切り離した複製）に当たる規則を `@media` ごと写す                                                                    |
| mermaid は見えてから描き、色を hex で焼く | `mermaid-block.tsx` と `src/browser/features/report/renderer/mermaid-theme.ts` の `tokenOfHex` | 見えるまで `pre.mermaid[data-pending="unseen"]`。hex とトークンの対応は `themed-svg` の印が持ち、写しの `restoreTokens` が `var(--トークン, #hex)` に戻す        |
| Chart は見えてから暗い色で canvas に描く  | `chart-block.tsx`                                                                              | canvas は `data-pending` を持たない。書き出しは `src/browser/features/report/report-export-chart.ts` の `renderExportCharts` が設定から明暗2枚を非同期に描き直す |
| 描いていない図を描かせる口                | `src/browser/features/report/seen-reveal.ts` の `revealUnseen`                                 | 根の中の `[data-pending="unseen"]` だけを「見えた」にする                                                                                                        |
| 画像は遅延で読む                          | `report-image.tsx`                                                                             | `loading="lazy"`                                                                                                                                                 |
| 依頼と時刻の置き場は幅で替わる            | `stream-card.tsx`・`request-block.tsx`                                                         | 広い画面は投稿の行の中に入り時刻は行が持つ。狭い画面は依頼の塊が単独で時刻を持つ。時刻は `HH:mm` だけ                                                            |
| 依頼と時刻は無いことがある                | `src/browser/domain/main-view/main-view-shape.ts` の `MainViewRequest`                         | `at`（エポックのミリ秒）は記録に時刻が無いと付かない。最初の依頼より前の記録のやり取りは `request` を持たない                                                    |
| 書き出しの表紙の依頼と日時                | `src/server/report/core/export/report-export-command.ts` の `mastheadOf`                       | 依頼は `firstLine`、日時は報告の時刻か依頼の時刻を `displayTime` で `YYYY-MM-DD HH:mm`                                                                           |
| ⌘P は空いている                           | `shortcut-key.ts` の `COMMAND_KEY`・`use-command-palette.ts`                                   | ⌘ の割り当てに P は無い                                                                                                                                          |
| 画面は `<style>` を差せる                 | `src/server/view-server/adapter/view-response.ts`                                              | `style-src 'self' 'unsafe-inline'`                                                                                                                               |
| 16進の色を書ける CSS                      | `test/architecture/style.test.ts`                                                              | `src/browser/` の `*.css` では `theme.css` だけ。shared の TS に色の値を持つ先例は `REPORT_EXPORT_LIGHT_TOKEN_VALUES`                                            |

## 決めたこと

### 1. 紙に出すもの（案A）

**採る: 紙は、依頼の1行目と日時の1行と、選んでいるやり取りの最終レポートの節だけ。ほかは印刷で落とす。**

- 最終レポートの節の中では、タスクの見出し行（`ReportHead`）を残し、紙の頭の操作（HTML で保存・広げる）と保存の知らせの行を落とす
- 選んでいない過去のやり取りは載らない（画面が描くのは選んでいる1件だけ）
- 選んでいないタブ・隠した前後の片側は載らない（ADR 0073「採らなかったこと」の書き出しと同じ扱い）
- `@page` は書かない。紙の大きさと余白はブラウザの印刷の設定に任せる（書き出しも書かない）

### 2. 形は `@media print` と静的な印だけで決める

**採る: ⌘P をページで受けない。紙の形は、描くときに付けた印（属性）を `@media print` の規則が読むだけで決まる。**

- ⌘P・メニューの「プリント」・Orca・cmux のどこから印刷しても同じ紙になる
- 印刷のときに足し外しする DOM は無い（下の壁 1 の描き始めを除く）
- 印と CSS だけなので、Chromium と WebKit の両方で `emulateMedia` で紙を測れる

### 3. データの形: 画面の DOM がそのまま紙（形A）

**採る: 紙の状態の持ち主は画面の DOM の1つだけ。紙そのものと紙の頭と紙が無いときの1行を `data-print` の印で示し、紙の中の部品は書き出しと同じ `reportExportMark` の印を読む。**

```ts
// 予定の名前。画面の部品が描くときに付ける
export const printMark = {
  /** 紙そのもの。選んでいるやり取りの最終レポートの節。画面に高々1つ */
  paper: { "data-print": "paper" },
  /** 紙の頭の1行（依頼の1行目と日時）。hidden で描き、印刷でだけ出す。paper の最初の子 */
  head: { "data-print": "head" },
  /** paper の無い画面の印刷で、紙の代わりに出す案内の1行。hidden で描き、paper が無いときの印刷でだけ出す。メインビューに常に1つ */
  absent: { "data-print": "absent" },
} as const

// shared（予定）: 書き出しの紙と画面の紙が両方使う印刷の規則
/** 影を落とす・欄外注の影を落とす・拡大の札を落とす・見出しの直後と図・表・コードの途中で改ページしない。scope の下に限る */
export function reportPrintRules(scope: string): string
/** color-scheme: light と REPORT_EXPORT_LIGHT_TOKEN_VALUES の宣言 */
export const REPORT_PRINT_LIGHT_TOKENS: string
```

- 紙の外: `@media print` の中で、`[data-print]` を持つ文書（会話の画面）に限り、`paper`・`absent` とその中身と祖先のほかを落とす。祖先は位置・高さ・overflow・格子・`container-type`・`justify-self`・地・影・枠をほどく（試作 `proto-print-common.css` の形）
- 印の無い画面（設定・キャラクターなど）と雑談の画面の印刷は今のまま
- 紙の中: drop は落とす。controls は中の `button` と札（`role="tooltip"`）を落とす。fold は `hidden="until-found"` の中身を開いて開閉の印を落とす。value は値の1行（`attr(data-report-export-value)`）に替える。zoom の口と `data-figure-shrunk` の「拡大」の札は落とす。plain はそのまま字で出る
- 紙の頭の操作と保存の知らせの行には `reportExportMark.drop` を付ける。書き出しの写しの根 `[data-report-body]` の外なので書き出しには効かない。印の語彙は「紙（書き出し・印刷）に出さない画面の操作」として1つのまま使い、名前は変えない
- 色: `@media print` の `:root` に `REPORT_PRINT_LIGHT_TOKENS`

### 4. 書き出した文書の印刷とのそろえ方

**採る: 影・畳み・拡大の札・改ページの規則と明るい色を shared の関数と定数にし、書き出しの文書と画面の紙の両方がそこから組む。**

- 書き出しの側: `REPORT_EXPORT_STYLE` の `@media print` を `reportPrintRules("main")` と書き出しだけの規則（`main` の余白・`details`・拡大の口）に分け、明るい色は `REPORT_PRINT_LIGHT_TOKENS` から組む。書き出した文書の見た目は変えない
- 画面の側: 規則の scope は `[data-print="paper"]`
- 明るい色の値は `REPORT_EXPORT_LIGHT_TOKEN_VALUES` の1か所に持つ。`theme.css` に印刷の色を書かない

### 5. 置き場

**採る: 画面の印刷の規則は `src/browser/features/report/` の1つのモジュールにまとめ、`printMark` と規則を組む関数を置く。画面の根が `<style>` で1回差す（React 19 の `<style href precedence>`）。**

- 画面の規則の選択子は `[data-print="paper"]`・`[data-print="absent"]`・`body:has([data-print])` の下に限る。書き出しの `reportExportCss` は文書から切り離した写しに当たる規則だけを拾うので、これらは写しへ入らない
- 壁ごとの規則（下の 1〜8）もこのモジュールに集める。分けると規則の勝ち負けが読み込み順に散る
- `docs/architecture/browser/bundle-style-component.md`「tsukumo が書くグローバルな CSS」の一覧に1行足す

### 6. 流し込むときの壁ごとの扱い

見本の試作で当たった壁 1〜7 と、コードを辿って見つけた壁 8。

| 壁                                                                                            | 扱い                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. 画面に入るまで描かない図（mermaid・Chart）が空のまま紙に出る                               | `beforeprint` で紙の中の描いていない図を描き始める（`revealUnseen` に紙を渡す）。その回の紙では、図の場所に1行の注を CSS で出す（`[data-pending="unseen"]` の `::before`、印刷でだけ。文の例「この図はまだ描いていない。画面で図まで送るか、印刷し直すと載る」）。Chart の canvas にも mermaid と同じ `data-pending="unseen"` を付け、描き始めと注の対象にそろえる                                                                                                                  |
| 2. 本文の箱の `container-type` で、高さを auto にした箱が 0 に解け、縦長の図の高さが 0 になる | 祖先をほどく規則で `container-type: normal`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 3. 声の帯の `justify-self: center` で、格子をほどいても幅が縮んで中央に残る                   | 同じ規則で `justify-self: auto`                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 4. 画面は暗い配色で、mermaid の svg と Chart の canvas は描いた時点の色を持つ                 | トークンで塗る部品は `REPORT_PRINT_LIGHT_TOKENS` で明るくなる。mermaid は描くときに SVG の色を `var(--トークン, #hex)` で書く（写しの `restoreTokens` を描く側へ移し、`themed-svg` の印と写しの読み替えを消す）。拡大の面は図を画像にして開くので var が解けず、後ろの hex（今の色）になる。Chart は描くときに明るい側の画を1枚（紙で字がにじまないよう2倍の密度で）描いて `<img>` で持ち、画面では隠し、紙では canvas を落としてその画を出す。描き方は書き出しの明るい側と共有する |
| 5. Chart の canvas が画面の幅のまま紙に出て、右が切れる                                       | 紙の `<img>` を `max-width: 100%; height: auto` で紙の幅に収める                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 6. 畳み（Astryx の Collapsible）の中身が閉じたまま                                            | `[data-report-export="fold"] [hidden="until-found"]` を `content-visibility: visible` で開き、開閉の印を落とす（書き出しの印刷が `details` を開くのと同じ）                                                                                                                                                                                                                                                                                                                         |
| 7. 選んでいないタブ・隠した前後の片側・過去のやり取りは DOM に無い                            | 載せない（決めたこと 1）                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 8. 画像の `loading="lazy"` で、見ていない画像が紙に載らないかもしれない                       | Chromium の `page.pdf` と WebKit で確かめる。載らなければ、紙の中の画像を `beforeprint` で `eager` に替える                                                                                                                                                                                                                                                                                                                                                                         |

### 7. 紙の頭と、紙が無いとき

**採る: 紙の頭は、選んでいるやり取りの依頼から描く印刷専用の1行にする。紙の無い画面の印刷は案内の1行だけの紙にする。**

- 頭の1行の依頼は、書き出しの表紙の帯と同じ取り方の1行目（`firstLine` を shared に移して共有する）
- 日時は `YYYY-MM-DD HH:mm`（`displayTime` と同じ形。shared に移す）。画面が持つ時刻は依頼の時刻だけなので、依頼を送った日時になる
- 依頼の無いやり取りは頭の行を描かず、時刻の無い依頼は日時を省く（書き出しの表紙の帯と同じ）
- 画面の依頼の塊（札・「全文」・コピー・幅による時刻の置き場の違い）は紙に使わない
- 紙が無い画面（迎える場面・待つあいだ・働くあいだ・最終レポートの無いやり取り）では `absent` の1行だけを紙に出す。文の例「印刷できる最終レポートがない。最終レポートのあるやり取りを選んでから印刷する」（書き手の判断。白紙や切れた画面より次の手が分かる）

## 書き出した文書とそろわない点

- 用語の注の一覧（`term`・`term-list`）は紙に出ない。書き出しは写しで一覧を組むが、印刷の CSS では組めない
- 表紙の帯（種類・タスク ID・終わり方・題）は無く、タスクの見出し行と、依頼と日時の1行になる
- 日時は、書き出しが報告の時刻を先に採るのに対し、紙は依頼を送った日時（ずれは数分から数時間。紙の行は「依頼とその日時」として読める）

## 失うもの

- 会話の流れ（進み具合・作業の経過・セリフ）と過去のやり取りは紙に残らない。選んでいる1件の最終レポートだけになる
- キャラクターは紙に出ない（書き出した文書にも載らない）
- 画面で図まで送らずに印刷すると、その回の紙では描いていない図が注の1行になり、刷り直しが要る
- 用語の注の一覧が紙に出ない

## 採らなかった案

| 案                                                                                            | 物差し                                                                                                                                                                                                                                                                                                     | 判定     |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 案B 本文の列（選んでいるやり取りのカード）を全部流し込む                                      | 進み具合の行・依頼の吹き出し・作業の経過・セリフは書き出しに無い部品で、部品ごとに印刷の規則が要る。「全部」と言っても選んでいるやり取り1件しか載らない（見本の「推奨と理由」）                                                                                                                            | 採らない |
| 案C ⌘P を受けて「HTML で保存」へ案内する                                                      | 画面の印刷では本文が紙に出ない。⌘P の keydown が実環境で届くか未確認のまま、届かない環境では手順の紙しか出ない。手数も3手に増える（見本の「推奨と理由」）                                                                                                                                                  | 採らない |
| 形B 印刷のときだけ書き出しの写しを紙にする（`beforeprint` で写しを差し、`afterprint` で外す） | `beforeprint` は非同期を待てず、Chart の明るい側と描いていない mermaid がメニューの印刷で入らない。印刷のたびに DOM を足し外しする隠れた状態が増え、写しの id が画面の id と重なる。写しは画面の祖先を失い、祖先つきの規則が外れる。`emulateMedia` は `beforeprint` を起こさないので WebKit で紙を測れない | 採らない |
| ⌘P をページで受け、図を描かせてから `window.print()` を呼ぶ                                   | keydown が届くかと `window.print()` が働くかが、実 Chrome・Safari・Orca・cmux で未確認。WKWebView のタブでは `window.print()` が何もしないことがあり、⌘P を奪うと印刷そのものが消える。注と刷り直しで足りる                                                                                                | 採らない |
| 最終レポートの図を見える前に手すきに描く                                                      | 見えたときだけ描く方針（`docs/architecture/display/rich-rendering.md`）を、届いた直後に図まで送らず印刷するという狭い場面のために変え、CPU の代が毎回かかる                                                                                                                                                | 採らない |
| Chart の canvas を CSS の反転で明るくする（試作の近似）                                       | 系列の色が明るい側の値（`--chart-series-*`）にならない                                                                                                                                                                                                                                                     | 採らない |
| 明るいトークンを `theme.css` の `@media print` に書く                                         | 値を TS（`REPORT_EXPORT_LIGHT_TOKEN_VALUES`）と2か所に持つ                                                                                                                                                                                                                                                 | 採らない |
| 依頼の行を画面の依頼の塊に印を付けて流す（試作の形）                                          | 広い画面と狭い画面で依頼と時刻の置き場が替わり、札・「全文」・コピーを印刷の規則で1つずつ潰すことになる。日付も出ない                                                                                                                                                                                      | 採らない |

## この ADR が改めるもの

| 文書・コード                                                                            | 扱い       | 改めたあとの形                                                                                                        |
| --------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------- |
| `src/server/report/core/export/report-export-style.ts` の `REPORT_EXPORT_STYLE`         | 実装で直す | `@media print` を共有の規則と書き出しだけの規則に分け、明るい色は共有の定数から組む。書き出した文書の見た目は変えない |
| `src/browser/features/report/report-export-copy.ts` の `reportExportMark`               | 実装で直す | `themedSvg` の印と写しの `restoreTokens` を消す（mermaid が描くときに var で書く）                                    |
| `src/server/report/core/export/report-export-command.ts` の `firstLine`・`displayTime`  | 実装で移す | shared へ移し、書き出しの表紙と紙の頭が共有する                                                                       |
| `docs/architecture/browser/bundle-style-component.md`「tsukumo が書くグローバルな CSS」 | 実装で直す | 画面の印刷の規則（根の `<style>` で1回差す）を一覧に足す                                                              |
| ADR 0073                                                                                | 変えない   | 書き出した文書の印刷はそのまま。会話の画面の印刷はそれと同じ紙になる                                                  |

## 未測定の前提（実装の段で確かめる）

- 紙の外が落ち、本文の高さで流れ、明るい色になることは、試作の CSS で Chromium の `page.pdf`（A4・背景あり）を撮って確かめた（report-caption は 3 ページ、report-tall-figure は 2 ページ）。実装の規則で、Chromium・WebKit の `emulateMedia` と Chromium の `page.pdf`（背景あり・なし）で測り直す
- WebKit で、mermaid の SVG の色の属性（fill・stroke）に書いた `var()` が効くか。効かなければ属性を style の宣言へ移す
  - 測った（2026-12-18）: 効く。属性のまま書く
- mermaid の色を var で書いても画面の図の色が変わらないか。透過を含むトークン（`--surface-raised`・`--ink-quiet`・`--ink-soft`）は、今は地に重ねた hex で焼いているので、var に戻すと重なる所の見え方が変わりうる（推測）。画面の画を前後で撮って比べ、変わるなら実装を止めて設計へ戻す
  - 測った（2026-12-18）: var のままだと変わる（flowchart の矢じりの根元と線の交点で最大 47/255）。`mermaid-theme.ts` が head に1つ持つ `<style>` で、画面だけ図の中のトークンを描いたときの hex に固定した（`@media screen { body pre.mermaid svg { … } }`）。固定は `pre` ではなく SVG に置く。`pre` に置くと、テーマの読み取り（`resolveThemeVariables` は `pre` でトークンを解く）が固定の値を拾い、色の変更を見落とす
  - 固定したあとの画面の図は、report-caption の flowchart・sequence・Chart を Chromium・WebKit で前後に撮り、撮り直しの揺れ（地の差 7/255 以内）を超える差が無い。書き出した文書の SVG も、手描きの線の `d` を除いて前と同じ文字列
  - 1つのトークンが2つの hex に解けたとき（不透明でないトークンを `themeVariables` とソースの `var()` の両方で使ったとき）は、固定する1つ目の hex だけを var で書く。2つ目を var で書くと画面の色が1つ目に替わる
  - 書き出しの `<style>` に写る、画面の SVG の `<style>` 由来の規則は、色が rgb から `var(--トークン, #hex)` の字に替わる。写した SVG 自身の `<style>`（前と同じ文字列で、文書の後ろにある）が同じ選択子で上書きするので、書き出した文書の見え方は変わらない（明暗・印刷の4通りを Chromium・WebKit で撮り、差 5/255 以内）
- 壁 8（`loading="lazy"` の画像が紙に載るか）
- 実 Chrome・Safari・Orca・cmux のメニューの印刷で `beforeprint` が起きるか。起きなければ、描いていない図は画面で図まで送るまで注の1行のまま

## 見直す条件

- 会話の流れや過去のやり取りも紙にしたいという要望が出たら、印刷の前に描き足す仕組み（壁 7）と案B を見本で比べ直す
- 描いていない図の注と刷り直しへの不満が続いたら、実 Chrome・Safari・Orca・cmux で ⌘P の keydown と `window.print()` を確かめたうえで、⌘P をページで受ける手を比べ直す
