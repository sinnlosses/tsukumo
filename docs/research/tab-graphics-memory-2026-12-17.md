# 部屋のタブの描画メモリの内訳を実タブで測った結果（2026-12-17）

ステータス: 調査（実タブで測った結果の記録）。
責務: cmux の WKWebView に載った部屋のタブと格子のページの描画メモリ（`vmmap` の `owned unmapped (graphics)`）が何で増えるかを、候補を1つずつ外した前後の差と、受け身の系列で測った値・測り方・道具の全文を持つ。
読む時: 描画メモリを減らす直しを設計するとき、直しの前後を測り直すとき。
直す時: 直しが入って測り直したとき、WebKit・cmux を更新して振る舞いが変わったとき。

計測は利用者が使っている実タブで、2026-12-17 23:42 から 12-18 01:07 まで行った。環境は cmux 0.65.2 の WKWebView（WebKit 22626.1.17.11.6）、macOS 27.3、メモリ 16GB・10 コア。部屋はどれも `pnpm run dev` で動いていた。計測中は機械全体でスワップが 4.3GB 使われ、load average は 2〜24 を行き来した。`kern.memorystatus_vm_pressure_level` は 23:51・23:59・00:07・00:16・00:50 の読みで一時的に 2 になり、ほかは 1 だった。関門は候補の前にだけ見るので、00:50 の回は止まった。00:07 は格子の受け身の読みで、ほかの3回は候補の途中の「後」か「戻し」の読み（3回読みのうち1〜2回）に 2 のときの値が入った。

読んだのは DOM の構造・件数・計算済みスタイル・`document.visibilityState`・タイトル先頭の状態記号と、プロセスのメモリだけ。本文・セリフ・ツールの引数・タイトルの文言は読んでいない。画面は撮っていない。

## 結論

前面の部屋のタブ（1612×960 CSS px・DPR 2）の描画メモリは、全部の候補を外しても 47.8MB が残り、これは画面と同じ大きさの面 2 枚（23.9MB×2）だった。上に乗る分のうち、外して確かに減ったのはスクロールする領域の層（22〜38MB）と、ぼかしの面の層（10〜11MB）の2つ。背景・立ち絵・顔の画像は描画のメモリにほとんど現れない（0〜2MB）。経過時間に比例した増加は見えず、隠れて動いていない部屋は一定、隠れて委譲が動いている部屋は 56〜178MB を行き来した。いちばん大きいのは格子のページで、4 部屋を並べて前面で 334〜555MB あった。背景にあった 302MB の状態は、この 80 分のあいだには現れなかった（部屋のタブの最大は 177.7MB）。

| 論点                        | 答え                                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1. 要因と大きさ             | スクロール域 22〜38MB、ぼかし 10〜11MB、下限（画面 2 枚）47.8MB。画像 3 種・CSS アニメーションの差し引きはノイズフロア（0〜2.2MB）前後 |
| 2. 何に比例するか           | 経過時間ではなく、描画の更新が続くか（委譲中）と、スクロールする領域の中身を 1 枚の面で持つか。隠れても面は手放されない                |
| 3. 見え方を変えずに減らす手 | ぼかしの一部（静止した背景の上だけの面）と、スクロール域の層の持ち方（試作で比べる）。画像の縮小配信は描画のメモリには効かない         |

## 測り方

### 指標

1回の読み取りは `vmmap <pid>` の全出力から `owned unmapped (graphics)` の行を1サーフェス1行（virtual・resident・dirty・swapped・`PURGE`）で取り、ヘッダの Physical footprint と合わせて記録する。PURGE の N は不揮発（中身を保つ）、V は揮発可（OS が捨ててよい）、E は捨てられて空。

| 指標 | 定義                                        | 使い道                                             |
| ---- | ------------------------------------------- | -------------------------------------------------- |
| G    | 全サーフェスの dirty＋swapped の和          | タスクの「描画のメモリ」                           |
| Gmin | 1時点の3回読みの G の最小                   | 裏面が V に落ちる揺れを除いた値                    |
| A    | PURGE が N か V のサーフェスの virtual の和 | 確保されている面の大きさ（中身の出入りで揺れない） |
| F    | Physical footprint                          | プロセス全体                                       |

1時点は3回読み（2秒おき）の中央値と範囲で持つ。差 = 後 − 前、漂い = 戻し − 前。差がノイズフロア（`none` の差の絶対値の最大）・漂いの絶対値・1MiB のどれよりも大きい候補を「効いた」とする。1MiB の下限は、前面の `none` の差が 0.0〜1.0MB でノイズフロアが 0 になり得るため足した。

### タブとプロセスの対応

`cmux top --all --processes --format tsv` が、ブラウザの surface ごとに WebContent の pid を出すので、それを使った。`performance.now()` と `ps -o etime=` の突き合わせは、ページが読み直された部屋（プロセスより若いページ）で成り立たないので使っていない。前後の対応は計測のたびに引き直している。

### 候補の登録表

外すのは `<style data-mem-probe="<id>">` の注入（`scroller` だけは属性 `data-mem-probe-scroller` の付与も）で、戻すのはその要素と属性の削除だけ。`scroller` は外す前のスクロール位置を属性に控え、戻したあと違っていれば戻す。後始末は何度打っても同じ状態に戻り、終了時の trap でも走る。class のセレクタは CSS Modules で名前が変わるので使わない。

| id         | 外す CSS                                                                                      | 効いたかの検査（外したあと 0）                      |
| ---------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `none`     | 空の `<style>`（対照）                                                                        | —                                                   |
| `blur`     | `*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}` | 計算済みの `backdrop-filter` が none でない要素の数 |
| `ground`   | `:root{--character-background-image:none!important}`                                          | `:root` の変数が `url(` を含むか                    |
| `portrait` | `[data-expression]>img{display:none!important}`                                               | 表示中の立ち絵の img の数                           |
| `face`     | `img[src*="/character/"]:not([data-expression]>img){display:none!important}`                  | 表示中の顔の img の数                               |
| `scroller` | 縦にあふれてスクロールできる要素に属性を付け `overflow:hidden!important`                      | `overflow-y` が auto・scroll であふれている要素の数 |
| `motion`   | `[data-expression]{animation:none!important}`                                                 | CSS アニメーションが動いている立ち絵の数            |
| `anim`     | `*,*::before,*::after{animation:none!important}`                                              | `CSSAnimation` の数                                 |
| `canvas`   | `canvas{display:none!important}`                                                              | 表示中の canvas の数                                |
| `mermaid`  | `svg[aria-roledescription]{display:none!important}`                                           | 表示中の該当 SVG の数                               |
| `all`      | `none` 以外の全部                                                                             | 全部の検査の和                                      |

外す前に要素が 0 件の候補は「不在」と記録して飛ばした（`canvas`・`mermaid` はどの回も不在）。`motion` は1回目の部屋（部屋A）の計測のあとで、`anim` の効きが立ち絵の無限の動きか、ほかの動きかを分けるために足した。

### 手順

1. 関門: 圧迫度が 1。cmux にタブを足さない
2. 隠れたまま `all` を1回当てる（前3回 → 外す → 30秒 → 後3回 → 戻す → 30秒 → 戻し3回）
3. `cmux select-workspace` で部屋のワークスペースを前面に出す。前の選択を控え、終わったら（失敗時も trap で）戻す。利用者が途中で別の画面へ移ったら、その場で止めて選択を戻さない
4. 60秒待って受け身で3回読む
5. `none` を2回、続けて各候補を1回、最後に `all` を1回。1候補の手順は 2. と同じ
6. 選択を戻し、60秒後に受け身で3回読む

並行して、全部のブラウザの surface を2分おきに1回ずつ読む受け身の系列を 80 分取った（除去中の pid は読まない）。委譲の有無は、`tw status` でその作業ツリーに `CLAIMED` の行があるか（next-task の流れはワークフローに委譲する）で取った。

### 揺れ

- 前面のタブでは G が読みのあいだ一定（`none` の差 0.0〜1.0MB）。A は V の面の出入りで `none` の差が 42〜104MB 揺れるので、差の判定には補助にとどめた
- 隠れていても DOM が更新されている部屋では、同じ大きさの面の対の片方が数秒ごとに N と V（dirty 0）を行き来し、G が ±38〜43MB 揺れる。隠れたままの値は Gmin と A で読む

### 予定からずれたこと

- 部屋A（下）は、計測の 40 秒前にページが読み直されていた（プロセスは 55 分）。「長く動いたタブ」には当たらない。dev の部屋は main を取り込むたびにページが読み直され、00:28 の時点で 4 部屋のページはどれも 3〜24 分だった
- 部屋A の計測の途中（00:01）で利用者が格子へ戻したので、そこで止めた。効いた候補の追加の2回と `all` は取れていない。以後は選択が替わったらその場で止める作りにした
- 画面を替える時間を縮めるため、部屋B では追加の2回を省いた。表の値は各候補1回
- 長く動いたページは、ソースが変わらない自分の部屋（部屋B）を読み直しから 40 分後に測り直して代えた

## 結果

### 部屋A: 読み直し直後のページ・古いプロセス・委譲あり

ワークスペース tsukumo-2、pid 66745。ページ 3〜14 分、プロセス 57〜68 分、要素 2,106〜2,180。外す前の G は 106〜144MB。

| 候補          |     差 G |    漂い G |  差 Gmin |        差 F |       消えた面の計 |               要素から見込む層 |
| ------------- | -------: | --------: | -------: | ----------: | -----------------: | -----------------------------: |
| `none`（2回） | 0.0, 0.0 | 0.0, +3.8 | 0.0, 0.0 | −43.1, +6.2 |                  — |                              — |
| `blur`        |    −10.0 |      −3.1 |     −9.9 |        −5.1 | 15.7（現れた 5.8） |                     5 枚で 9.1 |
| `ground`      |     +2.6 |     +34.2 |     +2.6 |        +4.0 |  6.3（現れた 8.9） |                           23.9 |
| `portrait`    |    −38.0 |     −36.6 |     −2.0 |       −43.5 |     揺れに埋もれた | 1.1（画像は 1145×1374 で 6.0） |
| `face`        |      0.0 |       0.0 |      0.0 |        +6.5 |                0.0 | 0.0（画像は 1254×1254 で 6.0） |
| `scroller`    |    −22.4 |       0.0 |    −22.4 |       −22.5 | 26.3（現れた 3.8） | 2 つで 13.5（高さ 3209・2828） |
| `anim`        |    −45.7 |     −31.7 |    −45.7 |       −22.3 | 47.1（現れた 1.3） |                              — |

単位は MB（MiB）。`portrait` の回は前の3回読みが揺れ（108〜145MB）の中にあり、G の差は揺れで、Gmin では −2.0。`anim` は戻したあとも −31.7 が残った（下の「アニメーションと層の組み替え」）。

### 部屋B: 起動直後（自分の部屋を読み直した直後）・委譲あり

ワークスペース tsukumo-4、pid 69345。00:08 に読み直し、ページ 3〜17 分、プロセス 78〜92 分、要素 1,961〜1,988。外す前の G は 131.6〜135.9MB で、内訳は 27.3MB×2・23.9MB×2・5.9MB×1 ほか 21 枚（26 枚で 131.6MB）。

| 候補          |      差 G |    漂い G |   差 Gmin |        差 F |                        消えた面の計 |               要素から見込む層 |
| ------------- | --------: | --------: | --------: | ----------: | ----------------------------------: | -----------------------------: |
| `none`（2回） | 0.0, +1.0 | 0.0, +1.0 | 0.0, +1.0 | −18.2, +2.4 |                                   — |                              — |
| `blur`        |     −11.4 |       0.0 |     −11.4 |       −10.5 |                                11.4 |                     5 枚で 8.8 |
| `ground`      |       0.0 |       0.0 |       0.0 |        −1.5 |                                 0.0 |                           23.9 |
| `portrait`    |      −1.4 |       0.0 |      −1.4 |        −4.0 |                                 1.4 |   0.9（画像は 800×800 で 2.4） |
| `face`        |      −0.2 |      −0.2 |      +3.0 |        −8.3 |                                 0.2 |   0.0（画像は 300×300 で 0.3） |
| `scroller`    |     −38.3 |       0.0 |     −38.3 |       −38.8 | 42.1（30.3MB×1 を含む。現れた 3.8） | 2 つで 13.6（高さ 2029・2765） |
| `motion`      |      −0.4 |      +1.0 |     +18.8 |        +0.1 |                 48.2（現れた 47.8） |                            1.4 |
| `anim`        |      −1.9 |     −28.9 |      −1.9 |        −2.5 |                                 1.9 |                              — |
| `all`         |     −58.8 |       0.0 |     −58.8 |       −59.9 |                                58.8 |                              — |

`all` を当てたあとに残ったのは 23.9MB×2 の 47.9MB だけ。`all` の差（−58.8）と個別の差の和（−53.5）の差は −5.3MB で、外せない残りは画面 2 枚分になる。

### 部屋B: 読み直しから 40 分後のページ・委譲あり

同じタブと同じ pid。ページ 44〜58 分、プロセス 119〜133 分、要素 1,976〜2,002。外す前の G は 106.2〜110.5MB で、やり取りの列の中身は 1 枚の面でなくタイル（4.05MB×4・3.61MB×4）で持っていた。00:45 に始めた回は `none` を2回取ったところ（00:50）で圧迫度が 2 に上がって関門で止まり、1 に戻った 00:51 から打ち直した。

| 候補          |      差 G |    漂い G |   差 Gmin |        差 F |        消えた面の計 |               要素から見込む層 |
| ------------- | --------: | --------: | --------: | ----------: | ------------------: | -----------------------------: |
| `none`（2回） | +2.2, 0.0 | +2.2, 0.0 | +2.2, 0.0 | −22.2, +5.1 |                   — |                              — |
| `blur`        |     −11.4 |       0.0 |     −11.4 |       −11.6 |                11.4 |                     5 枚で 8.8 |
| `ground`      |       0.0 |       0.0 |       0.0 |        +3.3 |                 0.0 |                           23.9 |
| `portrait`    |      −5.7 |      −4.4 |      −1.7 |       −10.6 | 16.5（現れた 10.7） |   0.9（画像は 800×800 で 2.4） |
| `face`        |       0.0 |       0.0 |       0.0 |        −1.4 |                 0.0 |   0.0（画像は 300×300 で 0.3） |
| `scroller`    |     −28.2 |       0.0 |     −28.2 |       −28.8 | 39.3（現れた 11.1） | 2 つで 13.6（高さ 2838・2639） |
| `motion`      |      −1.5 |      +2.1 |      −1.5 |        −1.3 |                 1.5 |                            1.4 |
| `anim`        |      −1.9 |       0.0 |      −1.9 |        −4.9 |                 1.9 |                              — |
| `all`         |     −60.3 |       0.0 |     −60.3 |       −60.8 |                60.3 |                              — |

ノイズフロアは 2.2MB。`all` を当てたあとに残ったのは、ここでも 23.9MB×2 と 0.1MB 未満の面 7 枚（計 48.0MB）。`all` の差（−60.3）と個別の差の和（−48.7）の差は −11.7MB で、候補を重ねて外したときにだけ消える面がある（`portrait` を外すと面の組み替えが起き、消えた 16.5MB と現れた 10.7MB が相殺している）。

### 3つの回の並び

| 候補       | 部屋A（ページ 3〜14 分） | 部屋B（ページ 3〜17 分） | 部屋B（ページ 44〜58 分） | 判定                                  |
| ---------- | -----------------------: | -----------------------: | ------------------------: | ------------------------------------- |
| `blur`     |                    −10.0 |                    −11.4 |                     −11.4 | 効いた（3回とも 5.91MB の面が消えた） |
| `scroller` |                    −22.4 |                    −38.3 |                     −28.2 | 効いた（中身を 1 枚で持つ回が最大）   |
| `portrait` |             −2.0（Gmin） |                     −1.4 |              −1.7（Gmin） | 1〜2MB（下限すれすれ）                |
| `motion`   |                        — |                     −0.4 |                      −1.5 | 揺れに埋もれた                        |
| `anim`     |      −45.7（漂い −31.7） |       −1.9（漂い −28.9） |                      −1.9 | 差し引きは揺れ（組み替え）            |
| `ground`   |                     +2.6 |                      0.0 |                       0.0 | 効かない                              |
| `face`     |                      0.0 |                     −0.2 |                       0.0 | 効かない                              |
| `all`      |                        — |                    −58.8 |                     −60.3 | 残りは画面 2 枚の 47.8〜48.0          |

単位は MB（差 G。`portrait` の部屋A と部屋B 40 分後は Gmin）。`canvas`・`mermaid` はどの回も不在。

### 消えた面と要素の大きさの突き合わせ

層の見込みは、要素の矩形（CSS px × DPR）から 1 行のバイト数を 256 の倍数に切り上げて求めた（`ceil(w·dpr·4 / 256)·256 × h·dpr`）。

- 23.9MB の面は 1612×960 の画面全体と一致する（13,056 B/行 × 1,920 行）。前面では 2〜3 枚あり、全部外しても 2 枚が残る
- `blur` で消えた 5.91MB の面はサイドバー（341×887、見込み 4.8MB）、ほかの 1〜2MB の面は上部の帯（1612×40）・入力欄（938×96）・フェーズの帯（938×40）・レポートの目次（234×254）に当たる（推定: 面の大きさと要素の矩形の近さで当てた）。見込みの和 8.8〜9.1MB に対し実測 10.0〜11.4MB
- `scroller` で消えた 30.3MB の面（7,936 B/行 × 4,003 行）は、やり取りの列（幅 962 CSS px）の中身の高さ 2029 CSS px とおおむね合う。2029 CSS px は DPR 2 で 4,058 行（30.7MB）なので、約1.4%ずれ、画面全体の 23.9MB のような厳密な一致ではない。列の中身が 2048 CSS px 程度より低いと中身の全高を1枚の面で持ち、高い回（部屋A の 3209、部屋B 40 分後の 2838）では 3.6〜4.0MB の面（タイル）数枚で持っていた（推定: WebKit が層の大きさでタイルに割るかを決めている）
- 背景の画像（1671×941、デコードで 6.0MB）・立ち絵（800×800〜1145×1374、2.4〜6.0MB）・顔（300×300〜1254×1254、0.3〜6.0MB）を外しても、対応する大きさの面は消えなかった。画像のデコード先は `owned unmapped (graphics)` の外にあると読める（推定）

### アニメーションと層の組み替え

- `anim` を外して戻すと、部屋A と部屋B の起動直後の回では G が下がったまま残った（部屋A −31.7MB、部屋B −28.9MB。40 分後の回は漂い 0）。部屋B では、やり取りの列の中身を持つ 30.3MB の面 2 枚（表と裏）が消え、タイル 8 枚（4.05MB×4・3.61MB×4、計 30.6MB）に替わった。部屋A は逆向きで、タイルが消えて 29.0MB の面1枚が現れた
- `motion`（立ち絵の動きだけ）を外すと、4.05MB と 3.55MB の面が 6 枚ずつ（45.6MB）消え、23.9MB の面が 2 枚現れた。差し引きは −0.4MB（部屋B の起動直後の回。40 分後の回は 1.38MB ほかの面が消えただけで −1.5MB）
- 列の中身の層は「全高の1枚（表裏で 2 枚になると 60MB）」と「タイル」を行き来し、層を作り直すきっかけ（アニメーションの付け外し）で入れ替わる。CSS アニメーションそのものの面は小さく、効いているのは組み替えのほう（推定）

### 隠れたままの除去

| 部屋                | 状態               |  差 G | 漂い G | 差 Gmin | 漂い Gmin |
| ------------------- | ------------------ | ----: | -----: | ------: | --------: |
| 部屋A（`all`）      | 隠れ・ページ 40 秒 | −52.6 |  −53.6 |   −53.5 |     −53.6 |
| 部屋B（`all`）      | 隠れ・読み直し直後 | −68.3 |  +53.4 |   −68.3 |       0.0 |
| tsukumo-3（`none`） | 隠れ・DOM が更新中 | −38.3 |   −2.4 |   −36.0 |     −36.0 |
| tsukumo-3（`all`）  | 隠れ・DOM が更新中 | −68.4 |    0.0 |   −32.5 |       0.0 |

- 隠れていても DOM が更新されている部屋では、除去が描画のメモリに届いた（部屋B・tsukumo-3 の `all` で G −68MB、戻すと元へ）。設計の前提「隠れたタブは描画が更新されない」は、動いている部屋では成り立たない
- ただし隠れたままの `none` の差が ±36〜38MB あり、候補ごとの値は前面でしか読めない
- 部屋A の隠れた `all` は戻したあとも −53MB が残った。外したことで面が N から V に移り（V の面が 77→155MB）、戻しても N に戻らなかった

### 受け身の系列

23:45〜01:05 に、全部のブラウザの surface を2分おきに1回ずつ読んだ（165 回。除去中の pid と、前面に出したあいだの部屋は読んでいない）。「別リポジトリの部屋」は 00:03 に新しく開かれた部屋のタブで、ここではリポジトリの名前を伏せた。

| 部屋                   | 表示 | 委譲 | 回数 | ページの経過（分） | G の中央値 |     G の範囲 | F の中央値 |
| ---------------------- | ---- | ---- | ---: | ------------------ | ---------: | -----------: | ---------: |
| tsukumo-2              | 隠れ | なし |    5 | 43〜51             |      104.7 |  89.8〜104.8 |      434.9 |
| tsukumo-2              | 隠れ | あり |   27 | 1〜53              |      116.3 |  60.3〜177.7 |      436.3 |
| tsukumo-3              | 隠れ | なし |   25 | 11〜45             |      100.4 |  84.2〜100.5 |      391.0 |
| tsukumo-3              | 隠れ | あり |   14 | 1〜67              |      112.7 |  56.5〜149.0 |      427.5 |
| tsukumo-4              | 隠れ | あり |   21 | 0〜66              |      105.8 |  61.3〜162.9 |      484.0 |
| 別リポジトリの部屋     | 隠れ | なし |    4 | 0〜7               |       65.6 |   35.1〜83.7 |      216.3 |
| 別リポジトリの部屋     | 隠れ | なし |   28 | 8〜62              |       93.3 |   83.7〜95.2 |      272.3 |
| 格子（4 部屋を並べる） | 前面 | —    |   18 | 0〜67              |      485.4 | 334.0〜555.1 |     1433.6 |
| 格子（4 部屋を並べる） | 隠れ | —    |   23 | 8〜65              |      416.1 | 281.1〜498.8 |     1126.4 |

ページの経過を 15 分ごとに区切った G の中央値（括弧は回数）:

| 部屋（委譲）               | 0〜14 分   | 15〜29 分   | 30〜44 分  | 45〜59 分  | 60 分〜    |
| -------------------------- | ---------- | ----------- | ---------- | ---------- | ---------- |
| tsukumo-2（あり）          | 87.5（7）  | 113.7（13） | 132.8（6） | 61.4（1）  | —          |
| tsukumo-2（なし）          | —          | —           | 89.8（1）  | 104.7（4） | —          |
| tsukumo-3（あり）          | 96.2（5）  | —           | —          | 92.1（5）  | 139.0（4） |
| tsukumo-3（なし）          | 100.4（2） | 100.4（9）  | 84.2（13） | 84.2（1）  | —          |
| tsukumo-4（あり）          | 162.9（1） | 61.9（6）   | 102.2（3） | 147.6（7） | 157.4（4） |
| 別リポジトリの部屋（なし） | 83.7（8）  | 93.3（7）   | 93.3（8）  | 93.3（7）  | 93.3（2）  |

ページの読み直し（経過が前の読みより小さくなった時点）:

- 格子: 00:03 の前（ページ 67 分 → 0 分、G 334.0 → 496.0）
- tsukumo-2: 23:46（上の「予定からずれたこと」）と 00:15 の前（27 分 → 1 分、G 60.3 → 78.2）
- tsukumo-4: 00:08（計測のために自分で読み直した。G 158.8 → 162.9 で、読み直した直後の要素 161 のときも面は残っていた）
- tsukumo-3: 00:25 の前（67 分 → 1 分、G 135.9 → 96.2）

前面に出す前後の読み（前面に出して 60 秒後・隠して 60 秒後の3回読み）:

| 部屋  | 時刻  | ページの経過 | 表示 |            G |            F |
| ----- | ----- | -----------: | ---- | -----------: | -----------: |
| 部屋A | 23:49 |      2〜3 分 | 前面 | 111.5〜150.0 | 463.7〜502.4 |
| 部屋B | 00:11 |         3 分 | 前面 |        131.6 | 531.7〜583.4 |
| 部屋B | 00:26 |        17 分 | 隠れ |  64.2〜106.7 | 469.2〜512.0 |
| 部屋B | 00:47 |        39 分 | 前面 |        106.1 | 541.4〜548.5 |
| 部屋B | 00:52 |        44 分 | 前面 |        108.3 | 571.2〜574.2 |
| 部屋B | 01:07 |        58 分 | 隠れ |   60.6〜99.5 | 463.9〜502.8 |

部屋A の隠す側は、利用者が選択を替えたところで止めたので取っていない。

## 論点ごとの答え

### 1. 描画のメモリを増やしている要因と大きさ

前面の部屋のタブの G（106〜150MB）は、次の層の和で読める。値は差 G（3 回の範囲）。

| 要因                               |                      大きさ | 根拠                                                                                           |
| ---------------------------------- | --------------------------: | ---------------------------------------------------------------------------------------------- |
| 画面と同じ大きさの面 2 枚（下限）  |                      47.8MB | `all` のあとも残る（1612×960・DPR 2 で 23.9MB×2）。窓の大きさで決まる                          |
| スクロールする領域の中身の層       | 22.4〜38.3MB（最大約 60MB） | 中身の全高を 1 枚の面で持つ回が大きい（30.3MB。表裏 2 枚で約 60MB）。タイルで持つ回は 22〜28MB |
| ぼかしの面の層                     |                10.0〜11.4MB | 5 枚。3 回ともサイドバーの 5.91MB の面が消え、戻すと元へ戻った                                 |
| 立ち絵の層                         |                  1.4〜2.0MB | Gmin の差。下限の 1MiB すれすれ                                                                |
| 候補を重ねて外したときだけ消える面 |                 5.3〜11.7MB | `all` の差と個別の差の和の差                                                                   |
| 背景・顔の画像                     |                 ±2.6MB 以内 | 外しても対応する大きさの面が消えない。デコード先は描画のメモリの外（推定）                     |
| CSS アニメーション                 |                  0.4〜1.9MB | 差し引きは小さいが、付け外しで列の中身の層が 1 枚とタイルのあいだで組み替わり ±30MB 動く       |
| canvas・mermaid の SVG             |                        不在 | 測った部屋のどれにも無かった。出る場面（図の入ったレポート）は測れていない                     |

背景にあった「起動直後 48MB」は、下限の 2 枚だけが残っている状態の値と一致する（推定。そのときの面の内訳は取っていない）。

### 2. 経過・隠れているか・委譲の有無のどれに比例するか

- **経過には比例しない。** 同じタブを前面で読むと、ページ 3 分で 131.6MB、39 分で 106.1MB、44 分で 108.3MB と、若いページのほうが大きかった（差はスクロールする領域の中身を 1 枚で持つかタイルで持つか）。委譲の無い部屋は隠れたまま一定で、別リポジトリの部屋は開いて 5 分で 35.1→83.7MB に上がったあと、54 分間 83.7〜95.2MB にとどまった。プロセス全体（F）は同じタブで 532→572MB と経過につれて増えたが、増えた分は描画のメモリの外にある
- **隠れても面は手放されない。** 隠れた部屋の G（56.5〜177.7MB）は前面（106〜150MB）と同じ幅か広い。隠して 60 秒後の3回読みは 64.2〜106.7MB・60.6〜99.5MB で、下がるのは対の片方が V（dirty 0）に落ちた読みだけだった。隠れて 300 秒を超えた部屋も、80 分の系列のあいだ破棄されなかった（cmux の既定 `hiddenWebViewDiscardDelaySeconds: 300` は、この環境の部屋のタブには効いていない様子。設定の値は読んでいない）
- **委譲（描画の更新が続くこと）で揺れる。** 委譲の無い部屋の G の範囲は 17MB 以内（開いた直後の 5 分を除く）、委譲の動いている部屋は 56.5〜177.7MB。揺れのもとは、表と裏の面の対の片方が数秒ごとに N と V を行き来すること（±38〜43MB）と、中身が伸びて層が組み替わること
- **dev の部屋は main を取り込むたびにページが読み直され**、15〜30 分ごとに積み上がりが消える。背景にあった 302MB（隠れて委譲を回した 39 分のタブ）は、この 80 分のあいだには現れなかった（部屋のタブの最大は 177.7MB）
- **いちばん大きいのは格子のページ**で、4 部屋を 1 つのプロセスに並べて前面 334.0〜555.1MB・隠れ 281.1〜498.8MB、F は 1.1〜1.6GB あった

### 3. 要因ごとに、見え方を変えずに減らせる手

| 要因                         | 手                                                                                                  | 扱い                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| スクロールする領域の中身の層 | 列を文書のスクロールに載せる・中身を区切って層の高さを抑える・全高の面が表裏 2 枚になる状態を避ける | 後段の課題（どれが効くかは試作で比べる）                           |
| ぼかしの面の層               | 裏が静止した背景だけの面（サイドバーと上部の帯と見込む。約 7MB）を、事前にぼかした背景の絵で描く    | 後段の課題                                                         |
| 立ち絵の層                   | —                                                                                                   | 1.4〜2.0MB で下限すれすれ。直しに値しない                          |
| 表示の寸法に合わせた画像     | —                                                                                                   | 描画のメモリに現れない。F の差はノイズフロア（18〜43MB）に埋もれた |
| CSS アニメーション           | —                                                                                                   | 差し引きは揺れ。組み替えはスクロールする領域の課題の論点に含めた   |
| 下限の 2 枚                  | —                                                                                                   | WebKit の根の層で、窓の大きさで決まる。ページの側から動かせない    |
| 隠れて更新が続く部屋の面     | —                                                                                                   | ページの側の手は非表示のビューの休止に当たり、取り下げ済み         |

## 後段の課題

ドラフトとして2件を登録した。

- 「静止した背景の上だけのぼかしを、事前にぼかした背景で描く」: 効果の見込みは 1 部屋あたり約 7MB、格子の前面で約 28MB（推定）
- 「スクロールする領域の層を、見え方を変えずに小さくする手を試作で比べる」: 効果の見込みは前面の部屋のタブ 1 枚あたり 22〜38MB（全高の面が表裏 2 枚の時点では最大約 60MB）

ドラフトにしなかった候補とその理由は、上の「3. 要因ごとに、見え方を変えずに減らせる手」の表の「扱い」の列にある。格子の除去は測っていないので、格子での効果は部屋の値を 4 倍した見込みにとどまる。後段では直しの前後を格子でも測る。

## 付録: 道具の全文

3つのファイルを `/tmp/memprobe/` に置いて使う。読み取りの記録（`samples-{m,p}.tsv`・`surfaces-{m,p}.tsv`・`elements.tsv`・`events-{m,p}.tsv`）も同じ場所に書く。機械ごとに替えるものが2つある。

- `memprobe.sh` の `GRID_SURFACE`: 格子のページの surface の ref。`cmux top --all --processes --format tsv` で引き直す
- `/tmp/memprobe/surface-names.tsv`: 受け身の系列で部屋の名前を引く表（1行に `surface:<n>` とワークスペースの名前をタブ区切り）。`cmux list-panels --workspace <ref>` で手で作る。無い surface は `unknown` になる

打ち方の例（今回の部屋B の 40 分後の回と同じ形）:

```
bash /tmp/memprobe/memprobe.sh passive 100 &
MEMPROBE_HIDDEN_ALL=0 MEMPROBE_REPEAT=0 bash /tmp/memprobe/memprobe.sh session aged2 surface:<n> workspace:<n> aged Y blur ground portrait face scroller motion anim canvas mermaid
python3 -I /tmp/memprobe/analyze.py table aged2
python3 -I /tmp/memprobe/analyze.py surfaces aged2-scroller-1
python3 -I /tmp/memprobe/analyze.py elements aged2
python3 -I /tmp/memprobe/analyze.py summary
```

部屋A の回だけは、ここに載せた版の1つ前の版で測った。違いは3つで、利用者が選択を替えたときに止める `front` が無い・`MEMPROBE_*` の切り替えが無い・候補に `motion` が無い。

### probe.js

cmux の `browser eval` に渡す関数。約 3.9KB を超えると eval が「Socket closed before reply」で落ちやすいので、縮めた形のまま置く。

```
(function(c,x){
const A="data-mem-probe",S=A+"-scroller",D=document,q=s=>[...D.querySelectorAll(s)],sh=e=>e.getClientRects().length>0,
bd=e=>{const s=getComputedStyle(e);return(s.backdropFilter||s.webkitBackdropFilter||"none")!=="none"},
sc=e=>{const o=getComputedStyle(e).overflowY;return(o==="auto"||o==="scroll")&&e.scrollHeight>e.clientHeight+1},
H="{display:none!important}",F='img[src*="/character/"]:not([data-expression]>img)',P="[data-expression]>img",M="svg[aria-roledescription]",
R={blur:[()=>q("*").filter(bd),"*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}"],
ground:[()=>/url\(/.test(getComputedStyle(D.documentElement).getPropertyValue("--character-background-image"))?[D.documentElement]:[],":root{--character-background-image:none!important}"],
portrait:[()=>q(P).filter(sh),P+H],
face:[()=>q(F).filter(sh),F+H],
scroller:[()=>q("*").filter(sc),"["+S+"]{overflow:hidden!important}"],
motion:[()=>q("[data-expression]").filter(e=>e.getAnimations().some(a=>a instanceof CSSAnimation&&a.playState==="running")),"[data-expression]{animation:none!important}"],
anim:[()=>D.getAnimations().filter(a=>a instanceof CSSAnimation),"*,*::before,*::after{animation:none!important}"],
canvas:[()=>q("canvas").filter(sh),"canvas"+H],
mermaid:[()=>q(M).filter(sh),M+H]},
K=Object.keys(R),I=x=>x==="all"?K:R[x]?[x]:[],
els=x=>I(x).flatMap(i=>R[i][0]().map(e=>[i,e])),
n=x=>els(x).length,
left=()=>q("["+A+"],["+S+"]").length,
cl=()=>{q("["+A+"]").forEach(s=>s.remove());q("["+S+"]").forEach(e=>{const t=+e.getAttribute(S);e.removeAttribute(S);if(e.scrollTop!==t)e.scrollTop=t});return left()},
ap=x=>{cl();const l=I(x);if(l.includes("scroller"))q("*").filter(sc).forEach(e=>e.setAttribute(S,String(e.scrollTop)));const s=D.createElement("style");s.setAttribute(A,x);s.textContent=l.map(i=>R[i][1]).join("\n");D.head.appendChild(s);return n(x)},
rc=x=>els(x).filter(([,e])=>e instanceof Element).map(([i,e])=>{const r=i==="ground"?{width:innerWidth,height:innerHeight}:e.getBoundingClientRect();return[i,Math.round(r.width),Math.round(r.height),devicePixelRatio,e.naturalWidth??e.width??"",e.naturalHeight??e.height??"",i==="scroller"?e.scrollHeight:""].join("|")}).join(";"),
mk=t=>!t||/^[\p{L}\p{N}]/u.test(t)?"-":String.fromCodePoint(t.codePointAt(0)),
tag=t=>D.getElementsByTagName(t).length,
st=x=>[Math.round(performance.now()/1000),D.visibilityState,mk(D.title),n(x),tag("*"),D.images.length,tag("svg"),tag("canvas"),n("blur"),n("anim"),n("scroller"),left(),devicePixelRatio,innerWidth,innerHeight].join("|");
return String(c==="struct"?st(x):c==="count"?n(x):c==="apply"?ap(x):c==="cleanup"?cl():c==="rects"?rc(x):"unknown:"+c)})
```

`struct` が返すのは、ページの経過秒・`visibilityState`・タイトル先頭の状態記号（文字か数字で始まれば `-`）・候補の件数・要素・画像・SVG・canvas・ぼかし・CSS アニメーション・スクロール域の件数・残った注入の数・DPR・画面の幅と高さで、本文は返さない。

### memprobe.sh

```
#!/bin/bash
# 部屋のタブの描画メモリ（vmmap の owned unmapped (graphics)）を、候補の除去の前後と受け身の系列で読む。
# 使い方:
#   memprobe.sh session <tag> <surface> <workspace> <role> <delegated> [candidates...]
#     MEMPROBE_HIDDEN_ALL=0 で隠れたままの all を、MEMPROBE_REPEAT=0 で有意な候補の追加の2回を省く
#   memprobe.sh step <run> <surface> <role> <delegated> <candidate>   (前面化は呼ぶ側)
#   memprobe.sh read <run> <surface> <role> <delegated> <candidate> <stage> <k>
#   memprobe.sh passive <minutes>
#   memprobe.sh cleanup <surface>
# 書き先は書き手ごとに分ける（m = 除去、p = 受け身）。合計は analyze.py が surfaces の行から導く。
# 利用者が途中で別の画面へ移ったら、その場で止めて選択を戻さない。
set -u
C=/Applications/cmux.app/Contents/Resources/bin/cmux
export CMUX_QUIET=1
J="$(< /tmp/memprobe/probe.js)"
GRID_SURFACE=surface:1000300020
CANDIDATES="blur ground portrait face scroller motion anim canvas mermaid"

js() {
  local i r
  for i in 1 2 3 4 5 6; do
    r=$("$C" browser --surface "$1" eval "($J)(\"$2\",\"${3:--}\")" 2>&1)
    case "$r" in
      Error*) sleep 0.5 ;;
      *) printf '%s' "$r"; return 0 ;;
    esac
  done
  printf 'ERR'
  return 1
}

browsers() {
  "$C" top --all --processes --format tsv 2>/dev/null |
    awk -F'\t' '$4=="process" && $6 ~ /^surface:[0-9]+$/ && $7 ~ /WebKi/ {print $6"\t"$5}'
}

pid_of() { browsers | awk -F'\t' -v s="$1" '$1==s {print $2; exit}'; }

etime_s() {
  ps -o etime= -p "$1" | tr -d ' ' |
    awk -F'[-:]' '{ if (NF==4) print $1*86400+$2*3600+$3*60+$4; else if (NF==3) print $1*3600+$2*60+$3; else print $1*60+$2 }'
}

now() { date +%Y-%m-%dT%H:%M:%S; }
selected() { "$C" workspace list 2>/dev/null | grep -o 'workspace:[0-9]*.*\[selected\]' | awk '{print $1}'; }
pressure() { sysctl -n kern.memorystatus_vm_pressure_level; }

event() {
  if [ "$1" = m ]; then
    printf '%s\t%s\t%s\t%s\t%s\n' "$(now)" "$2" "$3" "$4" "$5" >> /tmp/memprobe/events-m.tsv
  else
    printf '%s\t%s\t%s\t%s\t%s\n' "$(now)" "$2" "$3" "$4" "$5" >> /tmp/memprobe/events-p.tsv
  fi
}

surfaces_of() {
  awk -v sid="$1" '
    function b(x,  u, v) { u = substr(x, length(x)); v = x + 0
      if (u == "K") return v * 1024; if (u == "M") return v * 1048576; if (u == "G") return v * 1073741824; return v }
    /^owned unmapped \(graphics\)/ && /PURGE=/ {
      s = $0; sub(/^[^[]*\[/, "", s); sub(/\].*$/, "", s); split(s, f, " ")
      p = $0; sub(/^.*PURGE=/, "", p); p = substr(p, 1, 1)
      printf "%s\t%.0f\t%.0f\t%.0f\t%.0f\t%s\n", sid, b(f[1]), b(f[2]), b(f[3]), b(f[4]), p
    }' "$2"
}

footprint_of() {
  awk 'function b(x,  u, v) { u = substr(x, length(x)); v = x + 0
      if (u == "K") return v * 1024; if (u == "M") return v * 1048576; if (u == "G") return v * 1073741824; return v }
    /^Physical footprint:/ { printf "%.0f", b($3); exit }' "$1"
}

read_once() {
  local w=$1 run=$2 s=$3 role=$4 del=$5 cand=$6 stage=$7 k=$8
  local pid ts pl st fp sid up vmf
  pid=$(pid_of "$s")
  [ -n "$pid" ] || { event "$w" "$run" "$s" "$cand" "no-pid"; return 1; }
  ts=$(now)
  pl=$(pressure)
  st=$(js "$s" struct "$cand") || { event "$w" "$run" "$s" "$cand" "struct-failed"; return 1; }
  up=$(etime_s "$pid")
  sid="$ts-$pid-$w-$k"
  if [ "$w" = m ]; then
    vmmap "$pid" > /tmp/memprobe/vm-m.txt 2>/dev/null
    vmf=/tmp/memprobe/vm-m.txt
  else
    vmmap "$pid" > /tmp/memprobe/vm-p.txt 2>/dev/null
    vmf=/tmp/memprobe/vm-p.txt
  fi
  fp=$(footprint_of "$vmf")
  [ -n "$fp" ] || { event "$w" "$run" "$s" "$cand" "vmmap-failed"; return 1; }
  if [ "$w" = m ]; then
    surfaces_of "$sid" "$vmf" >> /tmp/memprobe/surfaces-m.tsv
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$sid" "$run" "$ts" "$pid" "$up" "$s" "$role" "$del" "$cand" "$stage" "$k" "$fp" "$pl" | paste - <(printf '%s\n' "$st" | tr '|' '\t') >> /tmp/memprobe/samples-m.tsv
  else
    surfaces_of "$sid" "$vmf" >> /tmp/memprobe/surfaces-p.tsv
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$sid" "$run" "$ts" "$pid" "$up" "$s" "$role" "$del" "$cand" "$stage" "$k" "$fp" "$pl" | paste - <(printf '%s\n' "$st" | tr '|' '\t') >> /tmp/memprobe/samples-p.tsv
  fi
}

reads() {
  local k
  for k in 1 2 3; do
    read_once "$@" "$k"
    [ "$k" -lt 3 ] && sleep 2
  done
  return 0
}

rects() {
  local run=$1 s=$2 cand=$3 r
  r=$(js "$s" rects "$cand") || return 0
  [ -n "$r" ] || return 0
  printf '%s\n' "$r" | tr ';' '\n' | awk -F'|' -v run="$run" -v s="$s" -v ts="$(now)" 'NF>1 {print run"\t"ts"\t"s"\t"$1"\t"NR"\t"$2"\t"$3"\t"$4"\t"$5"\t"$6"\t"$7}' >> /tmp/memprobe/elements.tsv
}

step() {
  local run=$1 s=$2 role=$3 del=$4 cand=$5 pres chk left
  [ "$(pressure)" = 1 ] || { event m "$run" "$s" "$cand" "pressure-$(pressure)-abort"; return 2; }
  if [ "$cand" = none ]; then pres=1; else pres=$(js "$s" count "$cand"); fi
  [ "$pres" = ERR ] && { event m "$run" "$s" "$cand" "count-failed"; return 0; }
  rects "$run" "$s" "$cand"
  if [ "$pres" = 0 ]; then event m "$run" "$s" "$cand" "absent"; return 0; fi
  event m "$run" "$s" "$cand" "present-$pres"
  reads m "$run" "$s" "$role" "$del" "$cand" before
  chk=$(js "$s" apply "$cand")
  if [ "$chk" != 0 ]; then
    event m "$run" "$s" "$cand" "ineffective-$chk"
    js "$s" cleanup > /dev/null
    return 0
  fi
  event m "$run" "$s" "$cand" "applied"
  sleep 30
  reads m "$run" "$s" "$role" "$del" "$cand" after
  left=$(js "$s" cleanup)
  event m "$run" "$s" "$cand" "restored-left-$left"
  sleep 30
  reads m "$run" "$s" "$role" "$del" "$cand" restored
}

visibility() { js "$1" struct - | cut -d'|' -f2; }

front() {
  [ "$(visibility "$2")" = visible ] && return 0
  event m "$1" "$2" - "not-visible-abort"
  return 3
}

reselect() {
  local s=$1 ws=$2 prev cur
  js "$s" cleanup > /dev/null
  prev=$(< /tmp/memprobe/prev-workspace.txt)
  cur=$(selected)
  if [ -n "$prev" ] && [ "$cur" = "$ws" ] && [ "$prev" != "$ws" ]; then
    "$C" select-workspace --workspace "$prev" > /dev/null
    event m reselect "$s" - "reselected-$prev"
  fi
}

finish() {
  reselect "$1" "$2"
  : > /tmp/memprobe/active.lock
}

session() {
  local tag=$1 s=$2 ws=$3 role=$4 del=$5
  shift 5
  local list="${*:-$CANDIDATES}" c sig pid
  [ "$(pressure)" = 1 ] || { echo "pressure $(pressure)"; return 2; }
  pid=$(pid_of "$s")
  [ -n "$pid" ] || { echo "no pid for $s"; return 2; }
  selected > /tmp/memprobe/prev-workspace.txt
  [ -s /tmp/memprobe/prev-workspace.txt ] || { echo "no selected workspace"; return 2; }
  printf '%s\n' "$pid" > /tmp/memprobe/active.lock
  trap "finish '$s' '$ws'" EXIT
  trap "exit 3" INT TERM HUP
  event m "$tag" "$s" - "start-pid-$pid-prev-$(< /tmp/memprobe/prev-workspace.txt)"
  if [ "${MEMPROBE_HIDDEN_ALL:-1}" = 1 ] && [ "$(visibility "$s")" = hidden ]; then
    step "$tag-hidden-all-1" "$s" "$role" "$del" all
  fi
  "$C" select-workspace --workspace "$ws" > /dev/null
  event m "$tag" "$s" - "selected-$ws"
  sleep 60
  front "$tag" "$s" || return
  reads m "$tag-front" "$s" "$role" "$del" - passive
  front "$tag" "$s" && step "$tag-none-1" "$s" "$role" "$del" none || return
  front "$tag" "$s" && step "$tag-none-2" "$s" "$role" "$del" none || return
  for c in $list; do
    front "$tag" "$s" && step "$tag-$c-1" "$s" "$role" "$del" "$c" || return
  done
  if [ "${MEMPROBE_REPEAT:-1}" = 1 ]; then
    sig=$(python3 -I /tmp/memprobe/analyze.py significant "$tag")
    event m "$tag" "$s" - "significant-[$sig]"
    for c in $sig; do
      front "$tag" "$s" && step "$tag-$c-2" "$s" "$role" "$del" "$c" || return
      front "$tag" "$s" && step "$tag-$c-3" "$s" "$role" "$del" "$c" || return
    done
  fi
  front "$tag" "$s" && step "$tag-all-1" "$s" "$role" "$del" all || return
  reselect "$s" "$ws"
  sleep 60
  reads m "$tag-back" "$s" "$role" "$del" - passive
  event m "$tag" "$s" - "done"
}

delegated_of() {
  local name=$1
  [ "$name" = grid ] && { printf -- '-'; return; }
  if tw status 2>/dev/null | awk -F'\t' -v n="$name" '$6=="CLAIMED" && index($7, n" ")==1 {f=1} END {exit !f}'; then printf Y; else printf N; fi
}

name_of() {
  local s=$1
  [ "$s" = "$GRID_SURFACE" ] && { printf grid; return; }
  awk -F'\t' -v s="$s" '$1==s {print $2; exit}' /tmp/memprobe/surface-names.tsv
}

passive() {
  local end s pid lock name del role vis tick
  end=$(( $(date +%s) + $1 * 60 ))
  while [ "$(date +%s)" -lt "$end" ]; do
    tick=$(date +%s)
    lock=$(< /tmp/memprobe/active.lock)
    browsers | while IFS=$'\t' read -r s pid; do
      [ "$pid" = "$lock" ] && { event p "passive" "$s" - "skip-locked-$pid"; continue; }
      name=$(name_of "$s")
      [ -n "$name" ] || name=unknown
      if [ "$name" = grid ]; then role=grid; else role=room; fi
      del=$(delegated_of "$name")
      read_once p "passive-$name" "$s" "$role" "$del" - passive 1
    done
    sleep $(( 120 - ($(date +%s) - tick) > 0 ? 120 - ($(date +%s) - tick) : 1 ))
  done
}

init() {
  [ -s /tmp/memprobe/samples-m.tsv ] || printf 'sid\trun\tts\tpid\tproc_uptime_s\tsurface\trole\tdelegated\tcandidate\tstage\tk\tfootprint_bytes\tpressure\tpage_uptime_s\tvisibility\ttitle_mark\tcheck_count\tn_el\tn_img\tn_svg\tn_canvas\tn_backdrop\tn_anim\tn_scroller\tprobe_left\tdpr\tvw\tvh\n' > /tmp/memprobe/samples-m.tsv
  [ -s /tmp/memprobe/samples-p.tsv ] || printf 'sid\trun\tts\tpid\tproc_uptime_s\tsurface\trole\tdelegated\tcandidate\tstage\tk\tfootprint_bytes\tpressure\tpage_uptime_s\tvisibility\ttitle_mark\tcheck_count\tn_el\tn_img\tn_svg\tn_canvas\tn_backdrop\tn_anim\tn_scroller\tprobe_left\tdpr\tvw\tvh\n' > /tmp/memprobe/samples-p.tsv
  [ -s /tmp/memprobe/surfaces-m.tsv ] || printf 'sid\tvirtual\tresident\tdirty\tswapped\tpurge\n' > /tmp/memprobe/surfaces-m.tsv
  [ -s /tmp/memprobe/surfaces-p.tsv ] || printf 'sid\tvirtual\tresident\tdirty\tswapped\tpurge\n' > /tmp/memprobe/surfaces-p.tsv
  [ -s /tmp/memprobe/elements.tsv ] || printf 'run\tts\tsurface\tcandidate\tidx\tcss_w\tcss_h\tdpr\tnat_w\tnat_h\tscroll_h\n' > /tmp/memprobe/elements.tsv
  [ -e /tmp/memprobe/active.lock ] || : > /tmp/memprobe/active.lock
  return 0
}

init
case "${1:-}" in
  session) shift; session "$@" ;;
  step) shift; step "$@" ;;
  read) shift; read_once m "$@" ;;
  passive) shift; passive "$@" ;;
  cleanup) shift; js "$1" cleanup; echo ;;
  selected) selected ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
```

### analyze.py

```
"""memprobe.sh の TSV から、候補ごとの差・漂い・ノイズフロアと、受け身の系列を導く。

使い方:
  python3 -I analyze.py significant <tag>   差がノイズフロアと漂いを超えた候補の id を空白区切りで出す
  python3 -I analyze.py table <tag>         候補ごとの差の表（Markdown）
  python3 -I analyze.py surfaces <run>      前後で消えた・現れたサーフェス（大きさごと）
  python3 -I analyze.py elements <tag>      候補の要素の矩形から見込む層の大きさ
  python3 -I analyze.py passive             受け身の系列（Markdown）
  python3 -I analyze.py summary             受け身の系列を部屋・表示・委譲ごとに畳んだ表と、ページの読み直し
  python3 -I analyze.py check               読み取りの件数と記録の健全性
"""

import csv
import statistics
import sys
from collections import Counter, defaultdict

DIR = "/tmp/memprobe/"
MIB = 1048576
METRICS = ("G", "GN", "A", "F")
DIFF_METRICS = METRICS + ("Gmin",)
SIGNAL_METRICS = ("G", "Gmin", "A")
MIN_EFFECT = MIB


def rows(name):
    try:
        with open(DIR + name, newline="") as f:
            return list(csv.DictReader(f, delimiter="\t"))
    except FileNotFoundError:
        return []


def load(writers=("m", "p")):
    samples = [r for w in writers for r in rows(f"samples-{w}.tsv")]
    by_sid = defaultdict(list)
    for w in writers:
        for s in rows(f"surfaces-{w}.tsv"):
            by_sid[s["sid"]].append(s)
    for r in samples:
        surf = by_sid.get(r["sid"], [])
        tot = lambda pred: sum(int(s["dirty"]) + int(s["swapped"]) for s in surf if pred(s))
        r["G"] = tot(lambda s: True)
        r["GN"] = tot(lambda s: s["purge"] == "N")
        r["A"] = sum(int(s["virtual"]) for s in surf if s["purge"] in ("N", "V"))
        r["F"] = int(r["footprint_bytes"])
        r["surf"] = surf
    return samples


def mib(x):
    return f"{x / MIB:+.1f}" if x is not None else "-"


def plain(x):
    return f"{x / MIB:.1f}"


def stage_stats(samples, run, stage):
    got = [r for r in samples if r["run"] == run and r["stage"] == stage]
    if not got:
        return None
    out = {"n": len(got), "vis": {r["visibility"] for r in got}, "reads": got}
    for m in METRICS:
        vals = [r[m] for r in got]
        out[m] = statistics.median(vals)
        out[m + "_range"] = (min(vals), max(vals))
    out["Gmin"] = out["G_range"][0]
    return out


def run_result(samples, run):
    b, a, z = (stage_stats(samples, run, s) for s in ("before", "after", "restored"))
    if not (b and a and z):
        return None
    res = {"run": run, "before": b, "after": a, "restored": z}
    for m in DIFF_METRICS:
        res["d" + m] = a[m] - b[m]
        res["z" + m] = z[m] - b[m]
    res["hidden"] = "hidden" in (b["vis"] | a["vis"] | z["vis"])
    return res


def runs_of(samples, tag):
    seen = []
    for r in samples:
        if r["run"].startswith(tag + "-") and r["stage"] in ("before", "after", "restored") and r["run"] not in seen:
            seen.append(r["run"])
    return seen


def cand_of(tag, run):
    rest = run[len(tag) + 1 :]
    return rest.rsplit("-", 1)[0]


def noise(results, tag):
    nf = {}
    nones = [r for r in results if cand_of(tag, r["run"]) == "none"]
    for m in DIFF_METRICS:
        nf[m] = max((abs(r["d" + m]) for r in nones), default=None)
    return nf, len(nones)


def significant(tag):
    samples = load(("m",))
    results = [r for r in (run_result(samples, x) for x in runs_of(samples, tag)) if r]
    nf, _ = noise(results, tag)
    out = []
    for r in results:
        c = cand_of(tag, r["run"])
        if c in ("none", "all", "hidden-all") or not r["run"].endswith("-1"):
            continue
        for m in SIGNAL_METRICS:
            if nf[m] is None:
                continue
            if abs(r["d" + m]) > max(nf[m], abs(r["z" + m]), MIN_EFFECT):
                out.append(c)
                break
    print(" ".join(out))


def table(tag):
    samples = load(("m",))
    results = [r for r in (run_result(samples, x) for x in runs_of(samples, tag)) if r]
    nf, n_none = noise(results, tag)
    print(f"ノイズフロア（none の差の絶対値の最大、{n_none} 回）: " + " / ".join(f"{m} {plain(nf[m]) if nf[m] is not None else '-'}" for m in DIFF_METRICS) + " MiB")
    print()
    print("| 回 | 隠れ | 前 G | 後 G | 差 G | 漂い G | 差 Gmin | 漂い Gmin | 差 A | 漂い A | 差 F | 漂い F | 前の範囲 G | 後の範囲 G |")
    print("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |")
    for r in results:
        b, a = r["before"], r["after"]
        print(
            f"| {r['run'][len(tag) + 1:]} | {'Y' if r['hidden'] else 'N'} | {plain(b['G'])} | {plain(a['G'])} | {mib(r['dG'])} | {mib(r['zG'])} | {mib(r['dGmin'])} | {mib(r['zGmin'])} | {mib(r['dA'])} | {mib(r['zA'])} | {mib(r['dF'])} | {mib(r['zF'])} | {plain(b['G_range'][0])}〜{plain(b['G_range'][1])} | {plain(a['G_range'][0])}〜{plain(a['G_range'][1])} |"
        )
    by_cand = defaultdict(list)
    for r in results:
        c = cand_of(tag, r["run"])
        if r["hidden"] and not c.startswith("hidden"):
            continue
        by_cand[c].append(r)
    print()
    print("前面で測る回のうち、読みのどれかが隠れていた回（利用者が選択を替えた回）は下の集計から外す。")
    print()
    print("| 候補 | 回数 | 差 G の中央値 | 差 G の範囲 | 差 Gmin の中央値 | 差 A の中央値 | 差 A の範囲 | 差 F の中央値 | 漂い G の最大 |")
    print("| --- | ---: | ---: | --- | ---: | ---: | --- | ---: | ---: |")
    for c, rs in by_cand.items():
        dg = [r["dG"] for r in rs]
        da = [r["dA"] for r in rs]
        med = lambda k: mib(statistics.median([r[k] for r in rs]))
        print(
            f"| {c} | {len(rs)} | {med('dG')} | {mib(min(dg))}〜{mib(max(dg))} | {med('dGmin')} | {med('dA')} | {mib(min(da))}〜{mib(max(da))} | {med('dF')} | {mib(max((r['zG'] for r in rs), key=abs))} |"
        )
    singles = [c for c in by_cand if c not in ("none", "all", "hidden-all")]
    if "all" in by_cand and singles:
        s = sum(statistics.median([r["dG"] for r in by_cand[c]]) for c in singles)
        a = statistics.median([r["dG"] for r in by_cand["all"]])
        print()
        print(f"all の差 G {mib(a)} MiB、個別の差 G の中央値の和 {mib(s)} MiB、差 {mib(a - s)} MiB")


def median_read(stats, metric="G"):
    reads = sorted(stats["reads"], key=lambda r: r[metric])
    return reads[len(reads) // 2]


def surfaces(run):
    samples = load(("m",))
    res = run_result(samples, run)
    if not res:
        print("no result")
        return
    for metric in ("GN",):
        b = median_read(res["before"], metric)
        a = median_read(res["after"], metric)
        key = lambda s: (int(s["virtual"]), s["purge"])
        cb = Counter(key(s) for s in b["surf"] if int(s["dirty"]) + int(s["swapped"]) > 0)
        ca = Counter(key(s) for s in a["surf"] if int(s["dirty"]) + int(s["swapped"]) > 0)
        gone = cb - ca
        came = ca - cb
        fmt = lambda c: ", ".join(f"{v / MIB:.2f}M({p})×{n}" for (v, p), n in sorted(c.items(), key=lambda kv: -kv[0][0])) or "なし"
        print(f"消えた: {fmt(gone)}")
        print(f"現れた: {fmt(came)}")
        print(f"消えた計 {sum(v * n for (v, _), n in gone.items()) / MIB:.1f} MiB / 現れた計 {sum(v * n for (v, _), n in came.items()) / MIB:.1f} MiB")


def passive():
    samples = [r for r in load(("p", "m")) if r["stage"] == "passive"]
    samples.sort(key=lambda r: r["ts"])
    print("| 時刻 | 部屋 | pid | ページの経過 | プロセスの経過 | 表示 | 委譲 | 要素 | 画像 | SVG | canvas | G | GN | A | F |")
    print("| --- | --- | --- | ---: | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
    for r in samples:
        print(
            f"| {r['ts'][11:16]} | {r['run']} | {r['pid']} | {int(r['page_uptime_s']) // 60}分 | {int(r['proc_uptime_s']) // 60}分 | {r['visibility']} | {r['delegated']} | {r['n_el']} | {r['n_img']} | {r['n_svg']} | {r['n_canvas']} | {plain(r['G'])} | {plain(r['GN'])} | {plain(r['A'])} | {plain(r['F'])} |"
        )


def layer_bytes(w, h, dpr):
    px_w = round(w * dpr)
    row = -(-px_w * 4 // 256) * 256
    return row * round(h * dpr)


def elements(tag):
    got = [r for r in rows("elements.tsv") if r["run"].startswith(tag + "-") and r["run"].endswith("-1")]
    seen = set()
    print("| 候補 | 要素 | CSS の大きさ | 層の見込み（MiB） | 画像の実寸 | デコードの見込み（MiB） | スクロールの高さ |")
    print("| --- | ---: | --- | ---: | --- | ---: | ---: |")
    for r in got:
        key = (r["candidate"], r["idx"])
        if key in seen or r["run"].rsplit("-", 2)[-2] == "all":
            continue
        seen.add(key)
        w, h, dpr = int(r["css_w"]), int(r["css_h"]), float(r["dpr"])
        nat = f"{r['nat_w']}×{r['nat_h']}" if r["nat_w"] else "-"
        dec = f"{int(r['nat_w']) * int(r['nat_h']) * 4 / MIB:.1f}" if r["nat_w"] else "-"
        print(f"| {r['candidate']} | {r['idx']} | {w}×{h} | {layer_bytes(w, h, dpr) / MIB:.1f} | {nat} | {dec} | {r['scroll_h'] or '-'} |")


def summary():
    samples = [r for r in load(("p",)) if r["stage"] == "passive"]
    samples.sort(key=lambda r: r["ts"])
    groups = defaultdict(list)
    for r in samples:
        groups[(r["run"].replace("passive-", ""), r["visibility"], r["delegated"])].append(r)
    print("| 部屋 | 表示 | 委譲 | 回数 | ページの経過（分） | G の中央値 | G の範囲 | F の中央値 |")
    print("| --- | --- | --- | ---: | --- | ---: | --- | ---: |")
    for (room, vis, dele), rs in sorted(groups.items()):
        g = [r["G"] for r in rs]
        ages = [int(r["page_uptime_s"]) // 60 for r in rs]
        print(f"| {room} | {vis} | {dele} | {len(rs)} | {min(ages)}〜{max(ages)} | {plain(statistics.median(g))} | {plain(min(g))}〜{plain(max(g))} | {plain(statistics.median([r['F'] for r in rs]))} |")
    print()
    last = {}
    for r in samples:
        room = r["run"].replace("passive-", "")
        up = int(r["page_uptime_s"])
        if room in last and up < last[room][0]:
            print(f"読み直し: {room} {r['ts'][11:16]} 以前（ページ {last[room][0] // 60} 分 → {up // 60} 分、G {plain(last[room][1])} → {plain(r['G'])}）")
        last[room] = (up, r["G"])


def check():
    for w in ("m", "p"):
        s = rows(f"samples-{w}.tsv")
        sf = rows(f"surfaces-{w}.tsv")
        sids = {r["sid"] for r in sf}
        missing = [r["sid"] for r in s if r["sid"] not in sids]
        print(f"{w}: samples {len(s)} surfaces {len(sf)} samples-without-surfaces {len(missing)}")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "significant":
        significant(sys.argv[2])
    elif cmd == "table":
        table(sys.argv[2])
    elif cmd == "surfaces":
        surfaces(sys.argv[2])
    elif cmd == "passive":
        passive()
    elif cmd == "check":
        check()
    elif cmd == "elements":
        elements(sys.argv[2])
    elif cmd == "summary":
        summary()
```
