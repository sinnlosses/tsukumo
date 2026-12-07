# 質問の添え書きの図も内容部品で直接描き、図の部品を Markdown に変換する経路を廃止する（2026-12-07）

ステータス: 採用

**質問の添え書きの図（`FigureBlock` の 7 種）も、報告と同じ内容部品の React の部品で直接描く。描く口は新設の `FigureLeaves`（`figure-leaves.tsx`）1つで、図の部品の並びと画像の置き場だけを受け、値（図表番号・札の色・欄外注）は既存の `reportLeafLayoutOf` で、部品はカタログのスキーマでの読み直しで作る。これで図の部品を Markdown に変換する経路（`reportSectionsMarkdown` と変換の関数 7 つ）は呼び手を失うので、廃止する。ただし表の部品は狭い器で最後の列を切るので、その修正を切り替えより前の段に置き、修正後の撮影で全列が読めなければ切り替えない。経路だけが組む印の語彙 20・sanitize の許可 12・CSS の宣言 156 は経路と一緒に削除し、内容部品と共用の CSS のうち `timeline` と `card-chain` は `leaf/` へ移す。移行は 9 段で、各段は 1 コミット。**

この ADR は ADR 0042 の未決 1 を決める。ADR 0042・0043・0080 の決定は覆さない。見た目の宣言の上限の持ち方は、同じ日に採用した ADR 0116（件数の台帳）に従う（論点 4）。計測の基準は作業ツリーの HEAD 7d4f2d1d8（2026-12-07）。撮影の画像は `docs/architecture/testing/visual-check.md` の「撮った画像はリポジトリに置かない」に従ってリポジトリの外に置き、この ADR には観察の結果だけを記録する。

## 課題

- 報告の内容部品は、ADR 0042 で React の部品による直接の描画へ移った。図の部品を Markdown に変換する経路の呼び手は、お伺いの詳細に出す添え書きの図だけが残る（`src/browser/components/page/conversation/components/inquiry/inquiry-detail.tsx` の 226 行目）。
- 同じ図の部品に描き方が 2 つある。報告では内容部品で描き、添え書きでは Markdown を経て `Markdown` の描画で描く。部品の見た目を変えるたびに、変換の関数・印の語彙・sanitize の許可・記法の CSS の 4 か所が追随する。
- 経路の出力を正解にした突き合わせのテストが、内容部品の振る舞いを経路の出力に縛っている。
- ADR 0042 の未決 1 は、使い手が質問の詳細だけになったかを数えて決めるとしていた。

## 前提の検証

### 経路の使い手

| 観測                         | 数値                                                                                                                                                                                                                               | 再現方法                                                                                                            |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `reportSectionsMarkdown`     | `src/` の呼び手は 1（`inquiry-detail.tsx`）。`test/` は直接の import が 7 本で、fixture（`test/fixture/report-markdown.ts`・`test/fixture/report-sections-markdown.ts`・`test/fixture/direct-leaf-compare.tsx`）経由を含めて 24 本 | `grep -rn "reportSectionsMarkdown" src test scripts` と、fixture の関数名での `grep -rlE`                           |
| 変換の関数 7 つ              | 7 つとも、参照は定義のファイルと `report-markdown.ts` だけ（`cardChainHtml`・`graphFoldHtml` は自分の単体テストも）                                                                                                                | `grep -rlwE "<関数名>" src test scripts`                                                                            |
| 変換の関数の定義のファイル   | 7 本とも、内容部品が使う関数・型が同じファイルに残る（計 14）                                                                                                                                                                      | `grep -rlw "<名前>" src`                                                                                            |
| 内容部品の class の読み方    | `leaf/` の `*-leaf.tsx` 28 本のうち 26 本が、`markdown.tsx` の中継（`figureClassName` など 14 種）で記法の CSS の class を読む                                                                                                     | `markdown.tsx` を import する leaf を `grep -l` で数えた                                                            |
| 経路だけが組む印             | 20                                                                                                                                                                                                                                 | 経路のファイル 10 本が `class="…"` に書く語と、`markdown.tsx` の中継・内容部品の呼び出しを照合した                  |
| 経路だけが使う CSS           | 156 宣言（うち見た目の宣言 40）                                                                                                                                                                                                    | 規則ごとの class を内容部品のコードと照合し、見た目の宣言は `visualDeclarationCount` で数えた                       |
| 経路だけが使う sanitize 許可 | 要素ごとの `data-*` の許可 12                                                                                                                                                                                                      | `data-*` を文字列で組むのは `graph-fold-html.ts` だけ。内容部品の `svg`・`graph` は JSX で描き、sanitize を通らない |

### 試作と撮影

論点 2 の形の口を作業ツリーに一時的に置き、`inquiry-detail.tsx` の図を差し替えた。型の検査（`tsc --noEmit`）は通った。撮影のあと差分は破棄した。

架空の疑似セッションで、7 種の図の部品を選択肢の図に載せた質問を作った。選択肢は 6 つで、`graph` は連鎖・折り返し・mermaid の 3 通りを含む。`scripts/capture/capture-view.ts` で、変更前と試作を広い画面 1400×1800（お伺いの詳細の幅 469px）と狭い画面 720×1800（「詳しく」で開くボトムシートの詳細の幅 606px）で撮った。計 24 枚。同じ表を報告の格子（`Grid` の 2 列。器の幅 350px）に置いた場面も撮った。

| 種類                           | 469px                                                  | 606px          | 変更前との差                                                      |
| ------------------------------ | ------------------------------------------------------ | -------------- | ----------------------------------------------------------------- |
| `list`（`flow`）               | 崩れなし                                               | 崩れなし       | 番号の列から Astryx の Stepper に替わる（報告の本文と同じ見た目） |
| `list`（名前つきの `bullet`）  | 崩れなし                                               | 崩れなし       | 名前を上の行に置く 2 段から、名前と説明の 1 行に替わる（同上）    |
| `list`（`cards`）              | 崩れなし                                               | 崩れなし       | なし                                                              |
| `table`（5 列・長い見出し）    | 5 列目の見出しと中身が右で切れ、器の中で横に転がらない | 5 列とも収まる | 変更前は折り返して全列が読める                                    |
| `compare`                      | 縦に積む                                               | 2 列           | なし                                                              |
| `mermaid`（`sequenceDiagram`） | 3 つ目の参加者が右で切れる                             | 全部出る       | なし（変更前も同じ形で切れる）                                    |
| `graph`（3 通り）              | 崩れなし                                               | 崩れなし       | なし                                                              |
| `code`                         | 長い行は横に転がる（ADR 0080 の論点 2）                | 同じ           | なし                                                              |
| `image`                        | 崩れなし                                               | 崩れなし       | なし                                                              |

- 24 枚とも、ページの横のはみ出しは 0px。
- 内容部品は面（`A2uiSurface`）の外でも、文脈の既定値のまま描けた。図表番号と題も出た。
- 報告の格子の中（350px）の表も、5 列目が同じ形で切れた。表の切れはお伺いの寸法に固有ではなく、表の部品が狭い器で列を切る既存の振る舞いである。

## 決めたこと

### 論点 1: お伺いのカードの中で内容部品が描けるか

**採る: 描ける。7 種とも面の外で既定の文脈のまま描け、カードの寸法で崩れたのは表の 1 件だけで、それは表の部品の既存の欠陥だった。表の修正を切り替えより前の段に置き、修正後に 469px の詳細と 350px の格子で全列が読めることを撮影で確かめてから切り替える。全列が読めないままなら切り替えず、経路を残してこの論点を決め直す。**

- 切り替えると、お伺いの広い画面（469px）で表が切れる。修正を先に置けば、お伺いの見た目は悪くならない。
- 表の修正は、報告の格子の中の表も直す。経路を残すと、1 つの欠陥のために表の描き方を 2 つ保つことになる。
- `mermaid` の `sequenceDiagram` が 469px で切れるのは変更前と同じで、切り替えの判断に影響しない（残る課題）。
- `list` の 2 種の見た目の差は、報告の本文と同じ見た目に揃う方向の差で、崩れではない。

### 論点 2: 変換の置き場と口の形

**採る: 描く口を `src/browser/features/report/` に新設する `figure-leaves.tsx` の `FigureLeaves` 1 つにし、図の部品から内容部品への変換を口の中に閉じる。**

- 入力は `readonly FigureBlock[]` と画像の置き場 `ReportImageSource` だけ。会話の domain（`InquiryOptionRow.figures`）と、答え待ちのカードの札の一覧が読む図の形は変えない。
- 値は `src/shared/report/report-leaf-value.ts` の `reportLeafLayoutOf` を節 1 つで呼んで得る。経路と同じ関数なので、図表番号・札の色・欄外注の振り方は変わらない。
- 部品は、図の部品の種類から部品名への表（`satisfies Record<FigureBlock["kind"], …>`）で名前を引き、`src/shared/report/a2ui-report-catalog.ts` の `a2uiReportComponentSchema` で読み直して作る。`FigureBlock` は readonly の配列を持ち、そのままでは部品の型に代入できない（7 種のうち 6 種が型の検査で落ちた）。読み直しはキャストを使わずにこの差を埋める。読み直しに失敗した図は描かない。7 種とも読み直しが通ることは測った。
- 描画は `src/browser/features/report/leaf/direct-leaf-view.tsx` の `directLeafViewOf` と `DirectLeaf` に渡し、図の順に並べる。外側の要素を挟まず、呼び手の `.detail-block` の直接の子にする（ADR 0042 の論点 2・4）。
- `InquiryDetail` は `reportSectionsMarkdown` と `Markdown` の代わりに、同じ `.detail-block` の中で `FigureLeaves` を呼ぶ。

### 論点 3: 削除できるもの

**採る: 下の表のとおり削除する。ファイルごと消せるのは `src/browser/features/report/report-markdown.ts`（136 行）だけで、変換の関数の定義のファイル 7 本は、内容部品が使う関数・型が残るので関数だけを消す。**

| 対象                                                              | 件数                                                                                                                                                                                                                                                          | 扱い                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `reportSectionsMarkdown` と節を組む非公開の関数                   | 1 ファイル・136 行                                                                                                                                                                                                                                            | ファイルごと削除                                                                       |
| 変換の関数                                                        | 7（`tableMarkdown`・`listMarkdown`・`compareMarkdown`・`graphLegendMarkdown`・`cardChainHtml`・`graphFoldHtml`・`imageMarkdown`）                                                                                                                             | 関数と、その関数だけが使う非公開の補助を削除                                           |
| 変換の関数と同じファイルにある、内容部品が使う関数・型            | 14（`ReportImageSource`・`reportImageProps`・`pictureAltOf`・`TagTones`・`tagTonesOf`・`comparisonImageAltOf`・`CardChainItem`・`cardChainOf`・`flowFitsRow`・`graphSource`・`graphLegendItemsOf`・`groupGrounds`・`graphFoldDrawingOf`・`GraphFoldDrawing`） | 残す                                                                                   |
| 変換の関数だけが使う補助                                          | 1（`src/shared/report/report-caption.ts` の `captionedMarkdown`）                                                                                                                                                                                             | 削除                                                                                   |
| 経路のほかにも使い手がある補助                                    | `foldedMarkdown`・`gutterGroupMarkdown`（`src/shared/report/drawn-entry-markdown.ts` の中で使う）                                                                                                                                                             | export だけ外す                                                                        |
| 同上                                                              | `sectionHeadingMarkdown`・`fencedMarkdown`・`joinParts`・`encodeMarks`・`withSequenceAutonumber`・`graphDrawingOf`                                                                                                                                            | 残す                                                                                   |
| 経路に頼るテスト                                                  | 24 ファイル（突き合わせ 9・変換の出力の検査 11・経路の出力を入力にした Markdown の描画の検査 4）と fixture 3 本                                                                                                                                               | 論点 5 の段 ③・④                                                                       |
| 経路だけが組む印（`src/shared/report/report-notation.ts` の語彙） | 20（`labeled-list`・`list-label`・`list-text`、`flow` と `flow-` で始まる 12、`cell-status` と `-ok`・`-warn`・`-ng`、`table-status-legend-swatch`）                                                                                                          | 削除。`src/shared/report/table-layout.ts` の `CELL_STATUS_MARKS` の `className` も外す |
| 経路だけが使う CSS                                                | 156 宣言（見た目の宣言 40）。`report-notation-summary.css` の名前つきの並びと流れの規則 144、`report-notation-body.css` の表の状態の印と凡例の見本の規則 12                                                                                                   | 印と同じコミットで削除                                                                 |
| sanitize の許可（`REPORT_SANITIZE_SCHEMA`）                       | 要素ごとの `data-*` の許可 12（`svg` 1・`rect` 4・`line` 1・`polygon` 2・`polyline` 3・`text` 1）                                                                                                                                                             | 削除                                                                                   |
| 同上                                                              | `svg` の要素 10 と共通の属性 25                                                                                                                                                                                                                               | 残す                                                                                   |
| 内容部品と共用の CSS                                              | `report-notation-timeline.css`（255 行・140 宣言）・`report-notation-card-chain.css`（133 行・69 宣言）・`report-notation-graph-fold.css`（71 行・29 宣言）                                                                                                   | 削除しない（論点 4）                                                                   |

- ADR 0043 は「記法の class・CSS は残る」とし、その理由を、面の部品が同じ class で描き、旧い記録の本文も同じ見た目で描くためとした。削除する印 20 はどちらにも当たらない。内容部品は使わず（流れは Astryx の Stepper、表の状態は `Badge` の色で描く）、書き手に渡す記法の文面がこれらの印を教えた履歴も無い（記法の文面の履歴を `git log -G` で探して 0 件）。経路が描くたびに組む印で、記録には残らない。したがって ADR 0043 の決定は覆さない。
- `svg` の要素と共通の属性は残す。以前の記法の文面は書き手に `svg` の `rect`・`line`・`path`・`text` を教えていたので、旧い記録の本文を組み直した `Markdown` の部品に書き手の `svg` が残りうる。

### 論点 4: CSS の移動と見た目の宣言の上限

**採る: 内容部品と共用の CSS のうち、`report-notation-timeline.css` を `leaf/timeline-leaf.css` へ、`report-notation-card-chain.css` を `leaf/graph-leaf.css` へ、1 ファイル 1 コミットで移す。`report-notation-graph-fold.css` は、`svg` の図の規則（`report-notation-figure.css`）に掛かる規則なので移さない。見た目の宣言の上限は、ADR 0116 の移行の段 6（`report-visual-declaration.test.ts` の `VISUAL_DECLARATION_LIMITS` を、`leaf/`・`renderer/` の範囲の合計の台帳へ置き換える段）が main に入っているかで扱いを分ける。入る前は、`VISUAL_DECLARATION_LIMITS` の移す前のファイルの行を消し、同じ件数で移した先のファイルの行を足す。入ったあとは、台帳に手を入れない。この ADR の段は、ADR 0116 の段 6 を待たない。**

ADR 0042 の未決 1 は、この 3 ファイルが Markdown の経路のために残るとしていた。2026-11-01 の注のとおり、3 つとも内容部品（`timeline-leaf.tsx`・`graph-leaf.tsx`・`svg-leaf.tsx`）が同じ class で読むので、経路を消しても削除はできない。移すのは、内容部品の見た目を `leaf/` に集めるためである。

上限の扱いを分ける理由は次のとおり。

- ADR 0116 の段 6 は、同じ ADR の段 3 が main に入ってから 14 日の確認（段 4）のあとに行う。この ADR の段 ⑤・⑦・⑧ をそれまで止めても、得るものが無い。
- 段 6 のあとの台帳は `leaf/` と `renderer/` の合計 1 つなので、`renderer/` から `leaf/` への移動では合計が変わらない。門（実数 ≤ 上限）も台帳ファイルの鮮度の検査も通る。
- この ADR の段のうち ADR 0116 の段 6 より先に入ったものは、段 6 が台帳を作る時点の実数に含まれる。前後が入れ替わっても、2 つの ADR の手順は食い違わない。

1 ファイルぶんの手順は次のとおり。

1. 記法の CSS（`report-notation.module.css`）の `@import` の行を消し、`leaf/leaf.module.css` の `@import` の並びに足す。並びは規則の重なり順なので、移した規則と勝ち負けを持つ規則より後ろに置く。
2. セレクタを書き換える。記法の CSS の規則は `.detail-block` の入れ子と `report-` の接頭辞で書かれている（`.detail-block .report-timeline`。詳細度は class 2 つ）。`leaf/leaf.module.css` の class は別のモジュールの名前になり、記法の CSS の `.detail-block` を指せない。入れ子と接頭辞を外し、根の class（`.timeline`・`.card-chain`）の下に入れ子にして、class 2 つの詳細度を保つ。根の要素の規則が記法の CSS の `.detail-block` の汎用の規則（箇条・`svg` の既定）に負けないかは、撮影で確かめる。
3. 内容部品が class を読む先を、`markdown.tsx` の中継から `leaf/leaf.module.css` の class へ替え、中継の型から移した名前を消す。
4. 印の語彙から移した名前を消す。語彙の印は記法の CSS に `report-<名前>` の class を持つことを規約テストが求めるので、CSS を移すコミットで一緒に消す。`card-chain` の印は段 ④ で `cardChainHtml` を消すまで経路が組むので、移すのは段 ④ のあと。
5. 見た目の宣言の上限を合わせる。セレクタの書き換えでは、見た目の宣言の数は変わらない。
   - ADR 0116 の段 6 の前: `test/architecture/report-visual-declaration.test.ts` の `VISUAL_DECLARATION_LIMITS` は、ファイルごとの上限を、増えても減っても落ちる両側で照合する。同じコミットで、移す前のファイルの行を消し、移した先のファイルの行を同じ件数（`timeline` 36、`card-chain` 14）で足す。
   - ADR 0116 の段 6 のあと: 台帳ファイルにも台帳の登録簿にも手を入れない。移動は `leaf/` と `renderer/` の範囲の中なので、合計は変わらない。
   - 余白と尺度の検査は、どちらの時点でも `src/browser` の CSS の合計で数えるので、付け替えは要らない。`EXCLUDED_DECLARATION_COUNTS` に 3 ファイルの行は無い。
6. 報告とお伺いの両方を、広い幅と狭い幅で、移す前後に撮って見比べる。

### 論点 5: 移行の段

**採る: 下の 9 段で移行する。各段は 1 コミット。段 ①〜④ は 1 つの後続のタスクで続けて行い、切り替えから経路の削除までの間に、使い手の無い経路が残る期間を作らない。段 ⑤〜⑨ は別の後続のタスクにする。**

| 段  | 内容                                                                                                                                                                                                                                                                                                                                                                                                                        | 前提 | 確かめ方                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| ①   | 表の部品が狭い器で列を切らないようにする（器の中で横に転がるか、折り返す）。表の部品の修正なので、報告の格子の中の表も直る                                                                                                                                                                                                                                                                                                  | なし | 5 列の表を、お伺いの詳細（469px）と報告の格子（350px）で撮り、全列が読めること                                       |
| ②   | 切り替え。`figure-leaves.tsx` を新設し、`InquiryDetail` の図を `FigureLeaves` で描く。7 種の描画・図表番号・読み直しに失敗した図を描かないことを単体テストで確かめる                                                                                                                                                                                                                                                        | ①    | 7 種を広い幅と狭い幅で撮り、崩れと横のはみ出しが無いこと                                                             |
| ③   | 突き合わせの 9 本から旧い経路との比較を外す。比較だけが守っていた振る舞い（役割・字・印の有無）は内容部品の出力の検査へ書き直し、ほかの単体テストと重なるものは消す。`test/fixture/direct-leaf-compare.tsx` から `oldLeafHtml`・`oldLeafTextNodes` を消し、面の外で描く `renderDirectLeaf` は残す                                                                                                                           | ②    | 内容部品のテストが通り、`grep -rn "oldLeaf" test` が 0 件                                                            |
| ④   | 経路の削除。`report-markdown.ts`・変換の関数 7 つと非公開の補助・`captionedMarkdown` を消し、`foldedMarkdown`・`gutterGroupMarkdown` の export を外す。変換の出力を検査する 11 本は経路の検査を消す（検査が残らないファイルは消す）。Markdown の描画の 4 本は入力を手書きの Markdown へ替える。`test/fixture/report-sections-markdown.ts` を消し、`test/fixture/report-markdown.ts` から経路の関数を消す                    | ③    | `grep -rn "reportSectionsMarkdown" src test scripts` が 0 件。未使用の export と型の検査が通る                       |
| ⑤   | 経路だけが組む印 20 と、その CSS の 156 宣言を消し、`CELL_STATUS_MARKS` の `className` を外す。見た目の宣言の上限は論点 4 のとおり分ける。ADR 0116 の段 6 の前は、`VISUAL_DECLARATION_LIMITS` の `report-notation-summary.css` を 64 から 30 に、`report-notation-body.css` を 62 から 56 にする。段 6 のあとは、`pnpm run format` が台帳ファイルの基底値を実数まで下げるので、生成された台帳ファイルを同じコミットに含める | ④    | 語彙・CSS の class の規約テストと、見た目の宣言の上限の検査（段 6 のあとは件数の台帳の門と台帳ファイルの鮮度の検査） |
| ⑥   | sanitize の要素ごとの `data-*` の許可 12 を消す                                                                                                                                                                                                                                                                                                                                                                             | ④    | sanitize の単体テスト                                                                                                |
| ⑦   | `report-notation-timeline.css` を `leaf/timeline-leaf.css` へ移す（論点 4 の手順。ADR 0116 の段 6 の前は上限 36 を付け替え、段 6 のあとは台帳に手を入れない）                                                                                                                                                                                                                                                               | なし | 移す前後の撮影と規約テスト                                                                                           |
| ⑧   | `report-notation-card-chain.css` を `leaf/graph-leaf.css` へ移す（同。段 6 の前は上限 14 を付け替え、段 6 のあとは台帳に手を入れない）                                                                                                                                                                                                                                                                                      | ④    | 同上                                                                                                                 |
| ⑨   | 任意: 中身が Markdown でなくなった `*-markdown.ts` を改名する。識別子は用語集を先に直す                                                                                                                                                                                                                                                                                                                                     | ④    | なし                                                                                                                 |

- 段 ③ を段 ④ より先に置くのは、突き合わせのテストが `reportSectionsMarkdown` を正解の側に使うため。経路を消す前に比較を外せば、段 ④ は削除だけになる。
- 段 ⑤ の印と CSS は同じコミットで消す。印だけを消すと CSS の class が誰にも読まれなくなり、CSS だけを消すと語彙の印が CSS に届かなくなって、どちらも規約テストが落ちる。
- 段 ⑦ は経路と関係なく行える。`timeline` の印は経路のファイルが組まない。

## 採らなかった案

| 案                                                                                        | 採らない理由                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 経路を残す                                                                                | 図の部品 1 つに描き方が 2 つ残り、見た目を変えるたびに 4 か所が追随する。試作で崩れたのは表の 1 件で、表の部品の既存の欠陥だった。経路を残しても報告の格子の中の表は直らない                                  |
| 部分的に直す（崩れない種類だけを内容部品で描き、表は経路に残す）                          | 経路と変換の関数が残るので、論点 3 の削除が 1 つも成り立たない。お伺いの詳細の中で、種類ごとに描き方が分かれる                                                                                                |
| 会話の domain が前もって部品と値を持つ（`InquiryOptionRow.figures` を部品と値の対にする） | 会話の domain が報告の内部（部品の ID と値の型）を持ち、同じ図が図の部品（札の一覧が読む）と内容部品の 2 つの形で並ぶ。答え待ちのカードの札の一覧とそのテストも変わる                                         |
| 根・節・内容部品の一覧を組んで `A2uiSurface` で描く                                       | `Report` の根の必須欄・演出・お願いなど、面の機能をお伺いへ持ち込む                                                                                                                                           |
| 表を切り替えのあとに直す                                                                  | 切り替えから修正までの間、お伺いの広い画面で表の最後の列が切れる                                                                                                                                              |
| `report-notation-graph-fold.css` も `leaf/` へ移す                                        | 規則は `svg` の図の外側の要素の class（`report-svg-figure`）に掛かり、その class の規則は `report-notation-figure.css` にある。単独で移すと、別のモジュールの class を指せない                                |
| 見た目の宣言の上限に触れる段 ⑤・⑦・⑧ を、ADR 0116 の段 6 のあとに回す                     | 段 6 は、ADR 0116 の段 3 が main に入ってから 14 日の確認のあとに行う。それまで、経路だけの CSS の削除と移動が止まる。2 つの形の差は `VISUAL_DECLARATION_LIMITS` の行を直すかどうかだけで、待つ理由にならない |

## 残る課題と再検討の条件

- 段 ① で、469px の詳細と 350px の格子の両方で表の全列が読めなければ、切り替えず論点 1 を決め直す。
- `mermaid` の `sequenceDiagram` は、469px の詳細で 3 つ目の参加者が右で切れる。変更前の経路でも同じで、この ADR の移行では直らない。
- 読み直し（論点 2）は境界の検査ではなく、readonly の型の差を埋めるためのもの。内容部品の `part` の型を readonly に広げれば不要になるが、`leaf/` の 35 ファイルが部品の型を参照するので、この ADR の範囲を越える。
- Markdown の描画のうち、経路の出力だけが通っていた分岐は、未使用の export と型の検査では拾えない。段 ④ で描画のテストの入力を手書きの Markdown へ替えるとき、再現できない検査は、その分岐を削除の候補として記録する。

## この ADR が改めるもの

| 文書                                                                           | 改め方 | 何を                                                                                             | 段                  |
| ------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------ | ------------------- |
| `docs/architecture/adr/0042-report-leaf-direct-react.md` の「未決」の 1        | 注     | 決まった日付と、この ADR への参照                                                                | この ADR と同じ変更 |
| `docs/architecture/adr/0042-report-leaf-direct-react.md` の「影響」の CSS の行 | 注     | 経路だけの CSS を削除する段                                                                      | この ADR と同じ変更 |
| `docs/glossary/block.md` の内容部品の定義                                      | 修正   | 報告の中は直接描き、Markdown を組むのは添え書きの図だけで、その経路の廃止をこの ADR が決めたこと | この ADR と同じ変更 |
| `docs/glossary/block.md` の内容部品の定義                                      | 修正   | `reportSectionsMarkdown` の名前を外す                                                            | ④                   |
