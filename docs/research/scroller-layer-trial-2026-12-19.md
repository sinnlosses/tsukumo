# スクロールする領域の層を小さくする手を試作で比べた結果（2026-12-19）

ステータス: 調査（疑似セッションで比べ、実タブで確かめた結果の記録）。
責務: スクロールする領域（メインビューの領域とサイドバーの区画の一覧）の描画のメモリを、見え方を変えずに減らす試作を注入で当て、前面の差で比べた値・面1枚とタイルの境目・採る手と理由・測り方・道具の差分を持つ。
読む時: スクロールする領域の層を小さくする直しを設計・実装するとき、直しの前後を疑似セッションで測り直すとき。
直す時: 直しが入って測り直したとき、Playwright・WebKit・cmux を更新して層の持ち方が変わったとき。

前回の実タブの計測（`docs/research/tab-graphics-memory-2026-12-17.md`「結果」）で、スクロールする領域の層が前面の部屋のタブの描画のメモリの 22〜38MB を占めると分かった。今回はその層を小さくする手を4つ試作し、見え方を変えずに効くものを比べた。

計測は 2026-12-19 に行った。疑似セッションは 10:42〜12:41 と 13:55〜14:02（素の中身での確かめ）、実タブは 13:40〜13:52（12:50〜13:37 の1回目は道具の不具合で G を読めず捨てた）。環境は macOS 27.3、メモリ 16GB・10 コア。疑似セッションは Playwright 1.65.2 の WebKit（`webkit-2388`、UA の版は `Version/27.2`）を headless で開き、実タブは cmux 0.65.2 の WKWebView で測った。圧迫度（`kern.memorystatus_vm_pressure_level`）は候補の前の関門で毎回 1 だった。3回読みの途中の4回（10:48・10:54・11:35・11:51）だけ 2 か 4 の値が入ったが、G は前後の読みと同じだった。同じ機械では、別の作業ツリーが単体テストと E2E を流していた。

読んだのは DOM の構造・件数・計算済みスタイル・矩形・`document.visibilityState`・タイトル先頭の状態記号と、プロセスのメモリだけ。本文・セリフ・ツールの引数・タイトルの文言は読んでいない。画面は撮っていない。疑似セッションの会話も架空だが、同じ線で測った。

## 結論

採る手は無い（採らない）。試作4つのうち、疑似セッションで空きを足して作った中身で効いたのは (b) `content-visibility: auto` だけだった（差 G は中身 2029 CSS px で −7.3MB、2838 CSS px で −7.7MB。3回とも同じ値で、同じ回の `none` のノイズフロアは 0.0MB）。ところが実タブ（素の中身 約 4,900 CSS px、下端の位置）では (b) の差 G は 0.0MB×3 で、面の出入りも無かった。同じ回の `scroller` は −39.8〜−42.9MB で、研究の値と合った。疑似セッションでも、空きを足さない素の中身（場面 `report-matrix`、3777 CSS px、下端の位置）では (b) は −1.9MB×3 で、消えたのは中の小さい層（1.59・1.42・0.33MB）だけ、転がる層のタイルは残った。(b) の −7.3・−7.7MB は、空きで作った中身に依る見込み（推定。なぜ依るかは確かめていない）。(a) 文書のスクロールに載せる近似は +76.4MB・+115.6MB と逆に増えた。(c) は全高の面が表裏2枚になる状態が疑似セッションで再現せず、作れなかった。(d) 仮想スクロールの近似は 0.0MB だった。

| 論点                              | 答え                                                                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. 比べた手                       | 空きの中身では (b) だけが効いた（−7.3・−7.7MB）が、実タブでは 0.0MB、素の中身の疑似セッションでは転がる層に効かなかった。(a) は +76〜116MB、(c) は作れず、(d) は 0 |
| 2. 面1枚とタイルの境目            | 中身 2048 CSS px で 30.5MB の面1枚、2049 で 4.05・3.61MB のタイル4枚。(b) は空きの中身では境目の下でも上でも効いた                                                 |
| 3. もう1つのスクロール域          | サイドバーの最初の区画の一覧（実タブで 314×678、中身 2771）。疑似セッションで中身を 2765 にして外すと −7.3MB                                                       |
| 4. 疑似セッションで同じ差が出るか | `scroller` は出る（−32.2MB〜−17.2MB。実タブは研究で −38.3・−28.2MB、今回 −39.8〜−42.9MB）。(b) は、空きで作った中身では実タブと同じ差が出なかった                  |
| 採る手                            | 採らない。スクロールする領域の層を、見え方を変えずに実タブで小さくできた手は無かった                                                                               |

## 測り方

### 宛先と読む行

道具は手順1本（`memprobe.sh`）で、宛先を2つ持つ。宛先は surface の接頭辞で決まり、宛先に依るものは `memprobe.sh` の `target()` の表だけが持つ。

| 宛先                    | eval の打ち先                                   | vmmap を読むプロセス                                                 | 読む行                       | 書き手 |
| ----------------------- | ----------------------------------------------- | -------------------------------------------------------------------- | ---------------------------- | ------ |
| `surface:<n>`（実タブ） | `cmux browser --surface <ref> eval`             | `cmux top --all --processes` の WebContent                           | `owned unmapped (graphics)`  | `m`    |
| `pseudo:<port>`（疑似） | 保持役（`pseudo.mjs`）の `POST /eval`（`curl`） | 保持役が返す GPU のプロセス（F には WebContent の footprint も足す） | GPU のプロセスの `IOSurface` | `s`    |

疑似セッションでは描画の面が WebContent ではなく GPU のプロセスの `IOSurface` の行に載り、WebContent には `IOSurface` の行も `owned unmapped (graphics)` の行も無い。実タブとは読む行が違うが、どちらの行も `[ virtual resident dirty swapped ]` と `PURGE=` を持つので、G・Gmin・A は同じ式で導ける。F は、実タブでは WebContent の Physical footprint、疑似セッションでは GPU と WebContent の Physical footprint の和（表には内訳も載せた）。

指標と判定は前回と同じ。G は全サーフェスの dirty＋swapped の和、Gmin は3回読みの G の最小、A は PURGE が N か V のサーフェスの virtual の和。1時点は3回読み（2秒おき）の中央値で持ち、差 = 後 − 前、漂い = 戻し − 前。差がノイズフロア（同じ組の `none` の差の絶対値の最大）・漂いの絶対値・1MiB のどれよりも大きい候補を「効いた」とした。単位は MB（MiB）。

### 疑似セッションのページ

保持役（`pseudo.mjs`）が fake driver の疑似セッション（場面 `report-tool`）を起こし、WebKit の 1612×960・DPR 2 のページを開いたまま持つ。`document.visibilityState` は visible。メインビューの領域（`main[data-region="main"]`）は幅 962 CSS px で、素の中身は 1777 CSS px。表示の高さは 666 CSS px で始まり、声の帯が畳まれると 702 CSS px になった（中身の高さは変わらない）。中身の高さは、領域の最後の子に高さを決めた空き（`div[data-mem-probe-spacer]`）を足して作った（`memprobe.sh pad`）。

場面は `report-tool` のままにした。空きで中身を 2029 にするには素の中身が 2029 以下でなければならず、それを満たす場面のうち欄（`[data-report-region]`）が最も多い（6つ）のが `report-tool` だった。

| 場面                    | 素の中身（CSS px） | 流れの項目 |  欄 |
| ----------------------- | -----------------: | ---------: | --: |
| `report-tool`           |               1777 |          3 |   6 |
| `body-fence-view`       |               1303 |          2 |   2 |
| `report-favor-steps`    |                817 |          2 |   3 |
| `report-interim-nested` |                702 |          3 |   3 |
| `turn-outline-many`     |                707 |          2 |   1 |
| `report-caption`        |               2753 |          3 |   4 |
| `report-blocks`         |               3100 |          3 |   6 |
| `report-matrix`         |               3777 |          3 |   4 |

### 候補の登録表

外すのは `<style data-mem-probe="<id>">` の注入と、候補が要るときの属性の付与（`mark`）で、戻すのはその要素と属性の削除だけ（スクロール位置は `data-mem-probe-scroller` に控えて戻す）。空きは候補の後始末では外さず、候補の前後で中身の高さを保つ。class のセレクタは CSS Modules で名前が変わるので使わない。効いたかの検査（当てたあと 0 件）は `find` が持つ。

| id                      | 当てる CSS と属性                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 効いたかの検査（当てたあと 0）                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `none`                  | 空の `<style>`（対照）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | —                                                                                                           |
| `scroller`              | 縦にあふれてスクロールできる要素に `data-mem-probe-scroller`（スクロール位置）を付け `[data-mem-probe-scroller]{overflow:hidden!important}`                                                                                                                                                                                                                                                                                                                                                                                                 | `overflow-y` が auto・scroll であふれている要素の数                                                         |
| `scroller-main`         | `scroller` と同じ CSS を、メインビューの領域だけに                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | メインビューの領域があふれているか                                                                          |
| `scroller-rest`         | `scroller` と同じ CSS を、メインビューの領域のほかだけに                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | メインビューの領域のほかであふれている要素の数                                                              |
| `doc-scroll`（(a)）     | `div:has(>div>main[data-region="main"]){height:auto!important}` `main[data-region="main"]{overflow-x:clip!important;overflow-y:visible!important;container-type:normal!important}` `[data-region=character],[data-region=sidebar]{position:sticky!important;top:0;align-self:start;height:var(--layout-grid-height)!important}` `[data-region=dispatch]{position:sticky!important;bottom:0;z-index:1}` `div:has(>div>main[data-region="main"])::before{position:fixed!important}`。メインビューのスクロール位置を文書のスクロール位置へ写す | メインビューの領域とその祖先に `overflow-y` が auto・scroll の要素が残るか、文書が転がらないとき 1          |
| `content-vis`（(b)）    | `[data-stream-group]>*,[data-report-region]{content-visibility:auto!important}` と、要素ごとに `data-mem-probe-size="<n>"` を付けて `[data-mem-probe-size="<n>"]{contain-intrinsic-size:auto <幅>px auto <高さ>px!important}`（当てる前に測った大きさ）                                                                                                                                                                                                                                                                                     | `content-visibility` が auto でない要素の数。転がる祖先の `scrollHeight` が当てる前と ±1px を超えて違えば 1 |
| `anim`（(c) の観察）    | `*,*::before,*::after{animation:none!important}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `CSSAnimation` の数                                                                                         |
| `virtual-item`（(d)）   | 転がる祖先の見えている範囲と前後1項目の外にある流れの項目（`[data-stream-group]>*`）に `data-mem-probe-virtual="<n>"` を付け、`[data-mem-probe-virtual]>*{display:none!important}` と `[data-mem-probe-virtual="<n>"]{box-sizing:border-box!important;width:<幅>px!important;height:<高さ>px!important;contain:strict!important}`                                                                                                                                                                                                           | 範囲の外で属性の無い単位の数。`scrollHeight` が ±1px を超えて違えば 1                                       |
| `virtual-region`（(d)） | `virtual-item` と同じ形を、レポートの欄（`[data-report-region]`）を単位にして                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 同上                                                                                                        |

(d) の近似は、単位を同じ高さの空きの箱にして中身の全高を保ち、React の子の並びには節を差し込まない。DOM の節は残るので、DOM を外すぶんの F の差は近似に入らない。前後1項目は TanStack Virtual の overscan の既定の値を確かめずに置いた値。(a) の近似は、入力欄・サイドバー・立ち絵を `sticky` で画面に留め、背景の擬似要素を `fixed` で画面に留めた。`.layout-center` の `contain: layout` が中の `fixed` の基準になるので入力欄には `sticky` を使った。近似と実物の見え方の差は「論点ごとの答え」に書いた。(c) は、`anim` の付け外しで全高の面が表裏2枚になる状態が出たら層を作り直させない形を候補にする予定だったが、出なかった。

### 手順

1. 関門: 圧迫度が 1。cmux にタブを足さない。実タブは `cmux select-workspace` を打たない
2. `memprobe.sh pad <宛先> main <高さ>` で中身の高さを作る（届いた高さが ±1px で合わなければ止まる）
3. `memprobe.sh confirm <tag> <宛先> <role> <delegated> 3 <候補...>` で候補の組を3巡する。1候補は前3回読み → 当てる → 30秒 → 後3回読み → 戻す → 30秒 → 戻し3回読み。候補ごとに `front`（visible か）を確かめる。済んだ回（最後の前・後・戻しの9回の読みがすべて visible の回）は飛ばすので、止まったら同じ命令で続きから打てる
4. 境目は `memprobe.sh sweep <tag> <宛先> <from> <to> <刻み>` で、各点で空きの高さを置き、10秒待って3回読む

フェーズ3（試作の比較）は、メインビューの領域を、流れの最後の項目の下端が表示の下端に来る位置に置いてから測った（`memprobe.sh seek <宛先> end`。scrollTop 1046）。scrollTop 0 では (d) の単位が全部「見えている範囲と前後1項目」に入り、(d) の2候補が不在になるため。

### 予定からずれたこと

- 最初の保持役は、計測を始めて1分後（10:43）にブラウザのプロセスが全部消え、`struct` が落ちた。保持役の記録には何も残らず、原因は分からない（10:48 の読みで圧迫度が 4 になっていたので、メモリの逼迫で落とされた見込み。推定）。保持役に `disconnected`・`crash`・`close` の記録を足して起こし直し、`none` の1回目から打ち直した。以後は落ちていない
- 境目の見込み（中身で約 2076 CSS px）は外れた。1900〜2300 を 50 刻みで読むと 2000 と 2050 のあいだで入れ替わったので、2030〜2050 を 2 刻み、2049 を1回読んで絞った
- `pad` の対象は「領域が転がるならその要素」の計算済みの値では決められなかった。サイドバーとやり取りの列の左の列（`[data-region="character"]`）は、領域そのものが `.layout-region` の `overflow-y: auto` を持つ。そこで、メインビューは領域そのもの、ほかは領域の中で最初の `overflow-y` が auto・scroll の子孫を対象にした
- 研究の `memprobe.sh session`（前面化と選択の戻しを打つ）と受け身の系列（`passive`）は外した。受け身の系列が要るときは前回の付録の版を使う
- 実タブは空きと位置合わせ（`pad`・`seek`）を打たず、素の中身の高さと利用者のスクロール位置のまま測った。中身が素で 3799〜4964 CSS px あり（12:43〜13:55 の読み。計測のあいだも伸びた）、空きでは 2838 に下げられない。位置は下端だった（13:55 の読みで scrollTop 4262・中身 4964・表示 702）
- 実タブは 12:48〜13:29 のあいだ前面と隠れを何度も行き来した。`confirm` の済んだ判定を、戻しの3回読みがあるかから、最後の前・後・戻しの9回の読みがすべて visible かに変え、隠れた読みを含む回は打ち直すようにした
- 実タブの1回目（tag `p4`、12:50〜13:37）は G を読めなかった。宛先の表で `owned unmapped \(graphics\)` を `awk -v` で渡したため `\(` が崩れて面の行に一つも当たらず、G が全部 0 になった（F は読めていた）。括弧を `[(]`・`[)]` に直して打ち直した（tag `p4b`）
- 実タブの1回目では、(b) は当てたあとに転がる祖先の `scrollHeight` が ±1px を超えて動き、効いたかの検査で止まった（3回とも）。実タブの項目は 62 のうち 61 の高さが端数で、上下の内側の余白と枠の和は 62 個で 130px あった。疑似セッションの版は四捨五入した border-box の大きさを `contain-intrinsic-size` に与えていたので、丸めない content-box の大きさに替えた（実タブの版の `sz`）。替えたあとは、当てても `scrollHeight` は動かなかった
- 実タブの (b) が 0.0MB だったので、予定に無い確かめとして、疑似セッションで空きを足さない素の中身（場面 `report-matrix`）の下端で `none`・(b) を3回ずつ測った（tag `p4n`）。(b) の大きさは実タブの版と同じ content-box の値にした

## 結果

### 論点4: 疑似セッションで scroller の差が出るか

`report-tool` の中身を 2029 と 2838 CSS px にして、`none` と `scroller` を交互に3回ずつ測った。

| 中身（CSS px） | 候補       |         差 G（3回） | 漂い G の最大 | 差 F の中央値（GPU / WebContent） | 消えた面                                     | 現れた面 |
| -------------: | ---------- | ------------------: | ------------: | --------------------------------- | -------------------------------------------- | -------- |
|           2029 | `none`     |     −0.5, −0.1, 0.0 |          −0.5 | −14.6（0.0 / +1.6）               | 0.22MB×2 ほか                                | なし     |
|           2029 | `scroller` | −32.2, −32.1, −32.2 |          +0.1 | −42.2（−46.8 / +3.9）             | 30.30MB×1、2.22・0.97・0.27・0.02MB          | 1.56MB×1 |
|           2838 | `none`     |      −0.5, 0.0, 0.0 |          −0.5 | −1.0（0.0 / −1.0）                | —                                            | —        |
|           2838 | `scroller` | −17.2, −17.2, −17.2 |           0.0 | −28.5（−32.0 / +1.2）             | 4.05MB×2・3.61MB×2、2.22・0.97・0.27・0.02MB | 1.56MB×1 |

差 G は3回とも負で、ノイズフロア（0.5MB）・漂い・1MiB の全部を超え、絶対値は研究の実タブ（2029 の回 −38.3MB、2838 の回 −28.2MB）と同じ桁（10MB 以上 100MB 未満）だった。消えた面も研究と同じ形で、2029 では 30.30MB の面1枚（7,936 B/行の全高の面）、2838 では 4.05・3.61MB のタイルだった。研究の 2838 の回のタイルは 4.05・3.61MB が4枚ずつで、疑似セッションは2枚ずつと少ない。F はノイズフロアが 16〜42MB あり、差の判定には使っていない。

### 分けた2候補（論点3）

メインビューの領域を 2029、サイドバーの最初の区画の一覧（`.sidebar-block-scroll`、299×679）を 2765（研究のもう1つのスクロール域の中身 2639〜2828 の中ほど）にして測った。

| 候補            |         差 G（3回） | 漂い G の最大 | 差 F の中央値（GPU / WebContent） | 消えた面                                                |
| --------------- | ------------------: | ------------: | --------------------------------- | ------------------------------------------------------- |
| `none`          |      −0.5, 0.0, 0.0 |          −0.5 | +2.3（0.0 / +2.3）                | —                                                       |
| `scroller`      | −39.5, −39.5, −39.5 |           0.0 | −44.8（−54.2 / +4.3）             | 30.30MB×1・2.42MB×2・2.22・2.17MB ほか（現れた 1.56MB） |
| `scroller-main` | −32.2, −32.2, −32.2 |           0.0 | −45.5（−47.9 / +2.4）             | 30.30MB×1 ほか（現れた 1.56MB）                         |
| `scroller-rest` |    −7.3, −7.4, −7.3 |           0.0 | −18.1（−22.1 / +4.0）             | 2.42MB×2・2.17・0.27MB                                  |

`scroller-main` と `scroller-rest` の差の和（−39.5MB）は `scroller` の差（−39.5MB）と同じだった。外した要素は2つ。

| 候補       | 領域（`data-region`） | CSS の大きさ | 中身の高さ | 層の見込み（表示の大きさ） |
| ---------- | --------------------- | ------------ | ---------: | -------------------------: |
| `scroller` | `main`                | 962×666      |       2029 |                     10.1MB |
| `scroller` | `sidebar`             | 299×679      |       2765 |                      3.3MB |

サイドバーの一覧は中身が境目（2048）より高いのでタイル（2.42MB×2・2.17MB）で持っていた。

### 面1枚とタイルの境目（論点2）

空きを外してから、中身の高さを振って読んだ。全高の見込みは `ceil(w·dpr·4/256)·256 × h·dpr`（幅 962・DPR 2 で 1 行 7,936B）で、面のどれかが見込みと2%以内で合えば「1枚」、3.4〜4.2MB の面が2枚以上なら「タイル」と読んだ。

| 中身（CSS px） | 面の数 | 最大の面 | 全高の見込み | 読み   | 3.4〜4.2MB の面 |    G |
| -------------: | -----: | -------: | -----------: | ------ | --------------: | ---: |
|           1900 |      7 |     28.4 |         28.8 | 1枚    |               0 | 55.8 |
|           2000 |      7 |     29.8 |         30.3 | 1枚    |               0 | 57.2 |
|           2030 |      7 |     30.3 |         30.7 | 1枚    |               0 | 57.7 |
|           2040 |      7 |     30.4 |         30.9 | 1枚    |               0 | 57.8 |
|           2048 |      7 |     30.5 |         31.0 | 1枚    |               0 | 57.9 |
|           2049 |     10 |     23.9 |         31.0 | タイル |               4 | 42.7 |
|           2050 |     10 |     23.9 |         31.0 | タイル |               4 | 42.7 |
|           2100 |     10 |     23.9 |         31.8 | タイル |               4 | 42.7 |
|           2300 |     10 |     23.9 |         34.8 | タイル |               4 | 42.7 |

（1900〜2300 の 50 刻みと 2030〜2050 の 2 刻みの読みから抜粋。抜いた点も同じ並び）

境目の前後で `none`・`scroller` を1組ずつ測り、入れ替わりを消えた面で裏づけた。中身 2048 では `scroller` で 30.50MB の面1枚が消え（差 G −32.4MB）、2049 では 4.05MB×2・3.61MB×2 のタイルが消えた（差 G −17.2MB）。

- 境目は中身 2048 CSS px（DPR 2 で 4,096 px）と 2049 のあいだ。中身がそれを超えると、メインビューの領域の中身の層は全高の面1枚からタイルに替わる。DPR 1 では測っていないので、境目が CSS px と画素のどちらで決まるかは分からない
- 面1枚の大きさは中身の高さに比例して伸び（2048 で 30.5MB）、タイルに替わると 15.3MB（表示の位置によって 4〜6 枚）に下がる。境目のすぐ上のほうが G は 15MB 小さい
- 面1枚の行数は中身の高さより約 33 CSS px 少ない（2048 で 4,030 行）。境目はその面の高さではなく中身の高さ（`scrollHeight`）で入れ替わった

### 試作の比較（論点1）

メインビューの領域を流れの最後の項目の下端の位置（scrollTop 1046、表示の高さ 702）に置き、`none`・`scroller` と試作5候補を3巡ずつ測った。同じ回の `none` のノイズフロアは、2029・2838 とも G 0.0MB。

中身 2029 CSS px（境目の下。素の状態は 30.3MB の面1枚）:

| 候補                    |         差 G（3回） | 漂い G の最大 | 差 F の中央値（GPU / WebContent） | 消えた面                            | 現れた面                                                       |
| ----------------------- | ------------------: | ------------: | --------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
| `none`                  |       0.0, 0.0, 0.0 |           0.0 | −0.1（0.0 / −0.1）                | —                                   | —                                                              |
| `scroller`              | −32.2, −32.2, −32.2 |          −0.1 | −46.9（−46.9 / 0.0）              | 30.30MB×1、2.22・0.97・0.27・0.02MB | 1.56MB×1                                                       |
| `doc-scroll`（(a)）     | +76.4, +76.4, +76.4 |           0.0 | +76.2（+76.3 / −0.1）             | 30.30MB×1、2.22・0.27・0.02MB       | 12.80MB×4・6.20・5.98MB・4.05MB×4・3.98MB×4 ほか（計 109.2MB） |
| `content-vis`（(b)）    |    −7.3, −7.3, −7.3 |           0.0 | −22.0（−22.0 / 0.0）              | 30.30MB×1                           | 4.05MB×3・3.61MB×3（計 23.0MB）                                |
| `anim`（(c) の観察）    |       0.0, 0.0, 0.0 |           0.0 | +0.6（0.0 / +0.6）                | なし                                | なし                                                           |
| `virtual-item`（(d)）   |       0.0, 0.0, 0.0 |           0.0 | −14.2（−14.8 / +0.6）             | なし                                | なし                                                           |
| `virtual-region`（(d)） |       0.0, 0.0, 0.0 |           0.0 | −14.5（−14.7 / +0.2）             | なし                                | なし                                                           |

中身 2838 CSS px（境目の上。素の状態はタイル6枚）:

| 候補                    |            差 G（3回） | 漂い G の最大 | 差 F の中央値（GPU / WebContent） | 消えた面                                    | 現れた面                                       |
| ----------------------- | ---------------------: | ------------: | --------------------------------- | ------------------------------------------- | ---------------------------------------------- |
| `none`                  |          0.0, 0.0, 0.0 |           0.0 | +2.5（−0.1 / +3.3）               | —                                           | —                                              |
| `scroller`              |    −24.9, −24.9, −24.9 |           0.0 | −34.8（−39.6 / +2.7）             | 4.05MB×3・3.61MB×3、2.22・0.97・0.27MB ほか | 1.56MB×1                                       |
| `doc-scroll`（(a)）     | +115.6, +115.6, +115.6 |           0.0 | +114.9（+114.3 / +0.7）           | 3.61MB×3、2.22・0.27・0.02MB                | 12.80MB×6・6.20MB・3.98MB×5 ほか（計 128.9MB） |
| `content-vis`（(b)）    |       −7.7, −7.7, −7.7 |           0.0 | −21.2（−22.4 / +1.1）             | 4.05MB×1・3.61MB×1                          | なし                                           |
| `anim`（(c) の観察）    |          0.0, 0.0, 0.0 |           0.0 | +3.1（0.0 / +2.9）                | なし                                        | なし                                           |
| `virtual-item`（(d)）   |          0.0, 0.0, 0.0 |           0.0 | −12.4（−14.8 / +2.5）             | なし                                        | なし                                           |
| `virtual-region`（(d)） |          0.0, 0.0, 0.0 |           0.0 | −12.4（−14.7 / +2.5）             | なし                                        | なし                                           |

- (b) は境目の下でも上でも効いた。下では 30.3MB の面1枚がタイル6枚（23.0MB）に替わり、上ではタイルが6枚から4枚に減った。なぜ替わるかは確かめていない。GPU のプロセスの Physical footprint は G より大きく 22MB 減った（3回とも。2838 の `none` の GPU 側のノイズフロアは 8.6MB）
- (a) は中身の層の面は消えたが、文書の根の層のタイル（12.80MB。画面の幅 1612 CSS px の帯）と、`sticky` にした領域ごとの層（6.20・5.98MB ほか）が現れて増えた
- (c) の観察の `anim` は、境目の下でも上でも面の出入りが無かった。研究で部屋B に出た「全高の面 2 枚（表と裏）」は、疑似セッションでは一度も現れなかった（`none` の前の読みも含め、全高の面は常に1枚）
- (d) は G が動かなかった。面の大きさは中身の全高（`scrollHeight`）と表示の位置で決まり、描く中身を減らしても変わらない。F は GPU 側で 12〜15MB 減ったが、`none` の F のノイズフロア（2029 で 51.3MB、2838 で 12.2MB）を超えない

### 実タブでの確認

実タブ（この作業ツリーの部屋。cmux 0.65.2 の WKWebView、窓 1680×960・DPR 2）で、`none`・`scroller`・(b) を3巡した（tag `p4b`）。メインビューの領域は 1015×678〜702 で中身 4809〜4898 CSS px、サイドバーの区画の一覧は 314×678 で中身 2771。どの回も前・後・戻しの9回の読みが visible で、ページの経過秒は減らず（読み直しなし）、関門の圧迫度は毎回 1 だった。

| 候補                 |         差 G（3回） | 漂い G の最大 | 差 F の中央値（WebContent） | 消えた面                                                          | 現れた面          |
| -------------------- | ------------------: | ------------: | --------------------------: | ----------------------------------------------------------------- | ----------------- |
| `none`               |      +9.8, 0.0, 0.0 |          +9.8 |                        +0.7 | 1回目だけ、24.90MB の面が PURGE V から N へ替わり、タイルが増えた | 4.05・3.98MB ほか |
| `scroller`           | −39.8, −41.9, −42.9 |          +1.6 |                       −42.4 | 4.05MB×3・3.98MB×3、2.55・2.36・2.31・2.25MB×2 ほか               | 1.64MB×2 ほか     |
| `content-vis`（(b)） |       0.0, 0.0, 0.0 |          +0.4 |                        +0.1 | なし                                                              | なし              |

ノイズフロアは `none` の1回目の +9.8MB（前の3回読みの G が 63.4〜99.2MB と揺れていた）。`scroller` の差はそれを超え、研究の 2838 の回（−28.2MB）より大きい。中身が高く、メインビューのタイル（4.05・3.98MB）が6枚あった。(b) は3回とも G も面も動かなかった。

疑似セッションで、空きを足さない素の中身（場面 `report-matrix`、中身 3777 CSS px、流れの最後の項目の下端の位置で scrollTop 3046）で、`none` と (b) を3巡した（tag `p4n`）。同じ回の `none` のノイズフロアは G 0.0MB。

| 候補                 |      差 G（3回） | 漂い G の最大 | 差 F の中央値（GPU / WebContent） | 消えた面           | 現れた面     |
| -------------------- | ---------------: | ------------: | --------------------------------- | ------------------ | ------------ |
| `none`               |    0.0, 0.0, 0.0 |           0.0 | −11.0（0.0 / −11.0）              | —                  | —            |
| `content-vis`（(b)） | −1.9, −1.9, −1.9 |           0.0 | −15.4（−16.6 / −0.1）             | 1.59・1.42・0.33MB | 0.77・0.69MB |

(b) を当てたあとも、転がる層のタイル（4.05MB×2・3.61MB×2）は残った。消えた・現れた面はタイルより小さい中の層で、どの要素の層かは確かめていない。フェーズ3で (b) が効いた2つの中身は、どちらも素の中身 1777 CSS px に空きを足して作っていて、(b) が当たる要素は流れの項目3つと欄6つの計9つで、その下に高さ 252〜1061 CSS px の空きがあった。当たる要素が 63〜65 の実タブと、7 の素の中身の疑似セッションでは、(b) は転がる層を小さくしなかった。

## 論点ごとの答え

### 1. 比べた手のうち、どれが前面の差で効くか

実タブで効いた手は無かった。空きで作った中身の疑似セッションでは (b) `content-visibility: auto` だけが効いた（−7.3MB・−7.7MB）が、実タブでは 0.0MB×3、素の中身の疑似セッションでは転がる層のタイルが残った（−1.9MB は中の小さい層）。測る前の予想（(b)・(d) は中身の全高を保つので境目の下の全高の面は変わらない、(a) は転がる層を無くす）は、空きの中身の (b) と (a) で外れた。空きの中身の (b) は全高の面をタイルに替えた。(d) は予想どおり変わらなかった。

| 手                                      | 差 G（空きの中身 2029 / 2838） | 差 G（実タブ） | 見え方とスクロールの振る舞いを変えずに作れる見込み                                                                                                                                                                                                                                 |
| --------------------------------------- | -----------------------------: | -------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) 文書のスクロールに載せる            |                 +76.4 / +115.6 |       測らない | 低い。増えるうえに、帯・入力欄・立ち絵・サイドバーを `sticky` で留める組み替えになる。お伺いのカードの上限（`cqh`）は器の大きさを失う。`useReportOutline` の `IntersectionObserver` は `main[data-region="main"]` を根に決め打ちしていて、転がらなくなった領域を根にしたままになる |
| (b) `content-visibility: auto`          |                    −7.3 / −7.7 |  0.0, 0.0, 0.0 | 作れる見込みはある（下の「(b) を入れるときに確かめること」）が、実タブで差が出ない                                                                                                                                                                                                 |
| (c) 全高の面が表裏2枚になる状態を避ける |                   作れなかった |       測らない | 2枚の状態が疑似セッションで再現しなかったので、避ける形を作れなかった                                                                                                                                                                                                              |
| (d) 仮想スクロール（TanStack Virtual）  |                      0.0 / 0.0 |       測らない | 低い（下の「(d) の適合性」）。G が減らないので、得られるのは DOM を外すぶんの F だけで、近似には入っていない                                                                                                                                                                       |

実タブで測ったのは、確かめの組（`none`・`scroller`・採る見込みだった (b)）だけ。

### 2. 面1枚とタイルの境目

中身 2048 CSS px（DPR 2 で 4,096 px）以下は全高の面1枚、2049 以上はタイルで持つ。空きで作った中身での各試作の効く側は次のとおり。

- (b) は両側で効いた。下では全高の面1枚をタイルに替えて −7.3MB、上ではタイルの数を減らして −7.7MB。境目の上でも、素の中身（疑似セッション 3777、実タブ 約 4,900）ではタイルの数は変わらなかった
- (a) は両側で増える（+76.4・+115.6MB）
- (c)・(d) はどちらの側でも 0

境目のすぐ上（2049）のほうがすぐ下（2048）より G が 15MB 小さい。中身の層は、全高の面1枚で持つより、タイルで持つほうが小さい。

### 3. もう1つのスクロール域

サイドバーの最初の区画の一覧（`src/browser/components/frame/sidebar/components/section.module.css` の `.sidebar-block-scroll`）。含まれる `data-region` は `sidebar`。実タブ（この作業ツリーの部屋のタブ）の DOM を 12:43 に読むと、`overflow-y` が auto・scroll の要素のうち縦にあふれていたのはメインビューの領域（1015×654、中身 3799）とこの一覧（314×679、中身 2646）の2つだけで、やり取りの列の一覧（216×71）はあふれていなかった。研究の「要素から見込む層 2 つで 13.5〜13.6MB」も、メインビューの領域（962×666 で 10.1MB）と幅 299 の一覧（299×約 700 で 3.3〜3.5MB）の和に合い、やり取りの列の一覧（234×254 で 0.9MB）では合わない。

疑似セッションで中身を 2765 にして外すと −7.3MB（タイル 2.42MB×2・2.17MB ほか）だった。実タブの `scroller` の回では、メインビューのタイル（4.05・3.98MB）のほかに 2.25〜2.55MB の面が8枚消えた（一覧の層と見込むが、どの要素の層かは確かめていない）。一覧の層を小さくする試作は作っていない（(b) が当たるのはメインビューの流れの項目とレポートの欄だけ）。

### 4. 疑似セッションで同じ差が出るか

`scroller` の差は出る。`scroller` の差 G は、疑似セッションで −32.2MB（中身 2029）・−17.2MB（2838）、研究の実タブで −38.3MB・−28.2MB、今回の実タブで −39.8〜−42.9MB と、向きも桁も同じだった。消えた面も同じ形（2029 で 30.3MB の面1枚、2838 で 4.05・3.61MB のタイル）。読む行は違う（疑似セッションは GPU のプロセスの `IOSurface`、実タブは WebContent の `owned unmapped (graphics)`）。

試作の差は、空きで作った中身では実タブと同じに出なかった。(b) は空きの中身で −7.3・−7.7MB、実タブで 0.0MB、素の中身の疑似セッションで −1.9MB（転がる層の外）だった。疑似セッションで手の差を測るときは、空きで中身を作らず、素の中身が目当ての高さの場面を使う。

## 採る手

採らない。スクロールする領域の層を、見え方を変えずに実タブで小さくできた手は無かった。空きで作った中身で効いた (b) は実タブで 0.0MB×3 で、素の中身の疑似セッションでも転がる層のタイルは残った。選び方（2026-12-18 の利用者の決定。差 G が最大の手を基準に、その手の3回の読みの範囲に収まる手があれば変える処理の少ないほうを採る）は、効いた手が無いので当たらない。

(b) を入れるとしたら変える処理は次の2つで、どちらも疑似セッションの空きの中身でしか差が出ていない。

- `src/browser/components/page/conversation/components/main-view/turn-card/stream.css` の `.stream-group` の子（流れの項目。描くのは `src/browser/components/page/conversation/components/main-view/turn.tsx` の `Turn`）に、`content-visibility: auto` と `contain-intrinsic-size: auto <見積もり>` を当てる
- `src/browser/features/report/leaf/body-region.tsx` の `RegionBox`（レポートの欄の入れ物）に同じ規則を当てる

### (b) を入れるときに確かめること

測り直して (b) を入れる判断になったときのために、見え方とスクロールの振る舞いへの影響を残す。

- `content-visibility: auto` は、描画を飛ばしていないあいだも layout・style・paint の封じ込めを掛ける。項目と欄の箱の外へはみ出す描画（影・フォーカスの輪・箱の外へ出す絶対配置）は切れる。見え方が変わらないかを、変更の前後の画で確かめる
- 試作は、当てる前に測った大きさを要素ごとに `contain-intrinsic-size` に与えた。実タブでは、四捨五入した border-box の大きさでも `scrollHeight` が ±1px を超えて動いた（「予定からずれたこと」）。本実装では大きさを要素ごとに与えられないので、一度も画面に入っていない項目の高さは見積もりのままになる（`auto` は一度描いた大きさを覚える）。見積もりがずれると `scrollHeight` が動き、下端への追従（`useStickToBottom` は `scrollTop = scrollHeight` で寄せる）と読み位置の保持（`useActiveTurnScroll` は見出しの矩形で測る）の位置がずれる。WebKit はスクロールアンカリングに対応していないので、ずれは補正されない
- やり取りの列の読み位置（`useReportOutline` の `IntersectionObserver`）は、描画を飛ばした中の見出しを交差しないものとして扱う見込み（推定）。画面に近づくと描かれるので、読み位置の判定は保たれる見込み
- ページ内検索と閉じた畳み（`hidden="until-found"`）の検索は、`content-visibility: auto` の中身が DOM に残るので当たる見込み（仕様の記述。WebKit では確かめていない）。印刷も、仕様では描画を飛ばさない（WebKit では確かめていない）
- 書き上げの演出と草稿の塊（`[data-report-region]` の子を数える）は、DOM が残るので対象が変わらない

## (d) の適合性

TanStack Virtual（`@tanstack/react-virtual`）で見えている範囲の単位だけを DOM に載せたときに、今のコードの処理がどうなるかを読んだ。TanStack Virtual の振る舞いは公式の文書（introduction・virtualizer・chat の各ページ）の記述で、版番号と overscan の既定の値は確かめていない。

| 処理                                                                                          | 今の作り                                                                                                                            | 描いていない単位があると                                                                                                   | 代わりの手                                                                        |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 読み位置の保持と先頭への送り（`useActiveTurnScroll`）                                         | 見出しの DOM（`readableHeadings`）の矩形で読み位置を測り、`scrollBy` で戻す。先頭へは `scrollIntoView` で送る                       | 描いていない単位の見出しは DOM に無いので、覚えた読み位置へ戻れず先頭へ送られる                                            | 読み位置を単位の番号と単位の中のずれで持ち、virtualizer の `scrollToIndex` で送る |
| 下端への追従（`useStickToBottom`）                                                            | 件数が増えたら `scrollTop = scrollHeight`。子の増減（`MutationObserver`）と器の縮み（`ResizeObserver`）でも寄せる                   | 全高は `getTotalSize()` で残るが、測っていない項目は見積もりの高さ。描き入れ・外しのたびに子の増減が起き、寄せが余分に走る | `anchorTo: 'end'`・`followOnAppend` に移す                                        |
| カードの頭の固定（`.turn-card-head`）                                                         | `position: sticky` で、流れの項目の外の兄弟                                                                                         | 頭は項目の外なので、項目を `absolute` と `transform` で置いても変わらない見込み。項目の中の `sticky` は公式に記述が無い    | 要らない見込み（項目の中に `sticky` を足すときは要確認）                          |
| やり取りの列から飛ぶ処理（`useReportOutline`）                                                | メインビューの DOM から `readableOutlineItems` で見出しを拾い、`IntersectionObserver` で読み位置、`scrollIntoView` で飛び先を決める | 描いていない単位の見出しは目次から消え、飛べない                                                                           | 目次をレポートのデータから作り、飛ぶのは単位の番号で                              |
| ページ内検索と閉じた畳みの検索（`test/e2e/fold-find-procedure.ts` の `findInsideClosedFold`） | ⌘F（`window.find`）と `hidden="until-found"`                                                                                        | DOM に無い語には当たらない                                                                                                 | 無い（ブラウザの検索を使う限り）                                                  |
| 印刷（`usePaperBeforePrint`）                                                                 | `beforeprint` で紙の中の図を描き始め、遅延の画像を読ませる                                                                          | 描いていない単位は紙に載らない                                                                                             | `beforeprint` で virtualizer を外して全部描く                                     |
| 上の項目の高さが変わったときの位置                                                            | WebKit はスクロールアンカリングに対応していない                                                                                     | 測り直しで上の項目の高さが変わると、見ている位置が飛ぶ                                                                     | `shouldAdjustScrollPositionOnItemSizeChange` で補正する                           |

加えて、`@tanstack/react-virtual` の依存を足すには利用者の承認が要る。測った差が G で 0 なので、描画のメモリを減らす手としては (d) を採らない。

## 付録: 道具

道具は作業ツリーの外の `/tmp/memprobe/` に置いて使った。読み取りの記録（`samples-s.tsv`・`surfaces-s.tsv`・`events-s.tsv`・`elements.tsv`、実タブは書き手 `m`）も同じ場所に書く。

打ち方の例（フェーズ3の中身 2029 の回と同じ形）:

```
node /tmp/memprobe/pseudo.mjs 47420 report-tool &
bash /tmp/memprobe/memprobe.sh pad pseudo:47420 main 2029
bash /tmp/memprobe/memprobe.sh seek pseudo:47420 end
bash /tmp/memprobe/memprobe.sh confirm p3h2029 pseudo:47420 pseudo - 3 none scroller doc-scroll content-vis anim virtual-item virtual-region
MEMPROBE_WRITER=s python3 -I /tmp/memprobe/analyze.py table p3h2029
MEMPROBE_WRITER=s python3 -I /tmp/memprobe/analyze.py surfaces p3h2029-content-vis-1
bash /tmp/memprobe/memprobe.sh unpad pseudo:47420
bash /tmp/memprobe/memprobe.sh sweep p2s pseudo:47420 1900 2300 50
MEMPROBE_WRITER=s python3 -I /tmp/memprobe/analyze.py sweep p2s
kill "$(cat /tmp/memprobe/pseudo.pid)"
```

tag には `-` を含めない（`analyze.py` が `<tag>-<候補>-<k>` で読み、候補の id は `-` を含む）。

`probe.js` は前回の付録（`docs/research/tab-graphics-memory-2026-12-17.md`「付録: 道具の全文」）の版からの差分を載せる。`memprobe.sh`・`analyze.py` は差分が全文より長くなるので全文、`pseudo.mjs`・`survey.sh` は今回足した道具の全文。`pseudo.mjs` の `<作業ツリー>` は、tsukumo の作業ツリーの絶対パスに置き換えて使う。

### probe.js の差分

疑似セッションで使った全部入りの版（5,195 バイト）。

```diff
@@ -1,25 +1,43 @@
 (function(c,x){
-const A="data-mem-probe",S=A+"-scroller",D=document,q=s=>[...D.querySelectorAll(s)],sh=e=>e.getClientRects().length>0,
-bd=e=>{const s=getComputedStyle(e);return(s.backdropFilter||s.webkitBackdropFilter||"none")!=="none"},
-sc=e=>{const o=getComputedStyle(e).overflowY;return(o==="auto"||o==="scroll")&&e.scrollHeight>e.clientHeight+1},
-H="{display:none!important}",F='img[src*="/character/"]:not([data-expression]>img)',P="[data-expression]>img",M="svg[aria-roledescription]",
-R={blur:[()=>q("*").filter(bd),"*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}"],
-ground:[()=>/url\(/.test(getComputedStyle(D.documentElement).getPropertyValue("--character-background-image"))?[D.documentElement]:[],":root{--character-background-image:none!important}"],
-portrait:[()=>q(P).filter(sh),P+H],
-face:[()=>q(F).filter(sh),F+H],
-scroller:[()=>q("*").filter(sc),"["+S+"]{overflow:hidden!important}"],
-motion:[()=>q("[data-expression]").filter(e=>e.getAnimations().some(a=>a instanceof CSSAnimation&&a.playState==="running")),"[data-expression]{animation:none!important}"],
+const A="data-mem-probe",S=A+"-scroller",V=A+"-virtual",Z=A+"-size",Hk=A+"-h",P=A+"-spacer",D=document,cs=getComputedStyle,
+q=s=>[...D.querySelectorAll(s)],sh=e=>e.getClientRects().length>0,
+au=e=>/auto|scroll/.test(cs(e).overflowY),sc=e=>au(e)&&e.scrollHeight>e.clientHeight+1,
+bd=e=>{const s=cs(e);return(s.backdropFilter||s.webkitBackdropFilter||"none")!=="none"},
+M='main[data-region="main"]',G="div:has(>div>"+M+")",mn=()=>D.querySelector(M),
+up=e=>{for(e=e.parentElement;e;e=e.parentElement)if(au(e))return e;return D.scrollingElement},
+ms=l=>{l.forEach(e=>e.setAttribute(S,e.scrollTop))},
+I1="[data-stream-group]>*",I2="[data-report-region]",
+hk=u=>{const s=u[0]&&up(u[0]),h=s&&s.getAttribute(Hk);return h&&Math.abs(s.scrollHeight-h)>1?[s]:null},
+cv=()=>{const u=q(I1+","+I2).filter(sh);return hk(u)||u.filter(e=>cs(e).contentVisibility!=="auto")},
+vf=k=>()=>{const u=q(k).filter(sh),b=hk(u);if(b)return b;if(!u.length)return[];const s=up(u[0]),r=s===D.scrollingElement?{top:0,bottom:innerHeight}:s.getBoundingClientRect(),
+v=u.map((e,i)=>{const g=e.getBoundingClientRect();return g.bottom>r.top&&g.top<r.bottom?i:-1}).filter(i=>i>=0),lo=v.length?v[0]-1:1/0,hi=v.length?v[v.length-1]+1:-1;
+return u.filter((e,i)=>(i<lo||i>hi)&&!e.hasAttribute(V))},
+sz=(Y,f)=>l=>{if(l[0]){const s=up(l[0]);s.getAttribute(Hk)||s.setAttribute(Hk,s.scrollHeight)}return l.map((e,i)=>{const g=e.getBoundingClientRect();e.setAttribute(Y,i);return"["+Y+'="'+i+'"]{'+f(Math.round(g.width),Math.round(g.height))+"}"}).join("")},
+vm=sz(V,(w,h)=>"box-sizing:border-box!important;width:"+w+"px!important;height:"+h+"px!important;contain:strict!important"),
+R={none:[()=>[],""],
+scroller:[()=>q("*").filter(sc),"["+S+"]{overflow:hidden!important}",ms],
+"scroller-main":[()=>q(M).filter(sc),"["+S+"]{overflow:hidden!important}",ms],
+"scroller-rest":[()=>q("*").filter(e=>sc(e)&&!e.matches(M)),"["+S+"]{overflow:hidden!important}",ms],
 anim:[()=>D.getAnimations().filter(a=>a instanceof CSSAnimation),"*,*::before,*::after{animation:none!important}"],
-canvas:[()=>q("canvas").filter(sh),"canvas"+H],
-mermaid:[()=>q(M).filter(sh),M+H]},
-K=Object.keys(R),I=x=>x==="all"?K:R[x]?[x]:[],
+"doc-scroll":[()=>{const m=mn();if(!m)return[];for(let e=m;e&&e!==D.documentElement;e=e.parentElement)if(au(e))return[m];const r=D.scrollingElement;return r.scrollHeight>r.clientHeight+1?[]:[m]},
+G+"{height:auto!important}"+M+"{overflow-x:clip!important;overflow-y:visible!important;container-type:normal!important}[data-region=character],[data-region=sidebar]{position:sticky!important;top:0;align-self:start;height:var(--layout-grid-height)!important}[data-region=dispatch]{position:sticky!important;bottom:0;z-index:1}"+G+"::before{position:fixed!important}",
+l=>{ms(l);const t=l[0]&&l[0].scrollTop;setTimeout(()=>{D.scrollingElement.scrollTop=t},0)}],
+"content-vis":[cv,I1+","+I2+"{content-visibility:auto!important}",sz(Z,(w,h)=>"contain-intrinsic-size:auto "+w+"px auto "+h+"px!important")],
+"virtual-item":[vf(I1),"["+V+"]>*{display:none!important}",vm],
+"virtual-region":[vf(I2),"["+V+"]>*{display:none!important}",vm]},
+I=x=>R[x]?[x]:[],
 els=x=>I(x).flatMap(i=>R[i][0]().map(e=>[i,e])),
 n=x=>els(x).length,
-left=()=>q("["+A+"],["+S+"]").length,
-cl=()=>{q("["+A+"]").forEach(s=>s.remove());q("["+S+"]").forEach(e=>{const t=+e.getAttribute(S);e.removeAttribute(S);if(e.scrollTop!==t)e.scrollTop=t});return left()},
-ap=x=>{cl();const l=I(x);if(l.includes("scroller"))q("*").filter(sc).forEach(e=>e.setAttribute(S,String(e.scrollTop)));const s=D.createElement("style");s.setAttribute(A,x);s.textContent=l.map(i=>R[i][1]).join("\n");D.head.appendChild(s);return n(x)},
-rc=x=>els(x).filter(([,e])=>e instanceof Element).map(([i,e])=>{const r=i==="ground"?{width:innerWidth,height:innerHeight}:e.getBoundingClientRect();return[i,Math.round(r.width),Math.round(r.height),devicePixelRatio,e.naturalWidth??e.width??"",e.naturalHeight??e.height??"",i==="scroller"?e.scrollHeight:""].join("|")}).join(";"),
+left=()=>q("style["+A+"],["+S+"],["+V+"],["+Z+"],["+Hk+"]").length,
+cl=()=>{q("style["+A+"]").forEach(s=>s.remove());q("["+V+"],["+Z+"],["+Hk+"]").forEach(e=>{e.removeAttribute(V);e.removeAttribute(Z);e.removeAttribute(Hk)});q("["+S+"]").forEach(e=>{const t=+e.getAttribute(S);e.removeAttribute(S);if(e.scrollTop!==t)e.scrollTop=t});return left()},
+ap=x=>{cl();const s=D.createElement("style");s.setAttribute(A,x);s.textContent=I(x).map(i=>{const[f,t,m]=R[i];return t+(m&&m(f())||"")}).join("\n");D.head.appendChild(s);return n(x)},
+rg=e=>{const r=e.closest("[data-region]");return r?r.getAttribute("data-region"):"-"},
+rw=(i,e)=>{const r=e.getBoundingClientRect();return[i,Math.round(r.width),Math.round(r.height),devicePixelRatio,e.naturalWidth??"",e.naturalHeight??"",e.scrollHeight,rg(e)].join("|")},
+rc=x=>els(x).filter(([,e])=>e instanceof Element).map(([i,e])=>rw(i,e)).join(";"),
+pd=x=>{const[k,v]=x.split(" "),r=D.querySelector('[data-region="'+k+'"]'),t=r&&(r.matches(M)?r:[...r.querySelectorAll("*")].find(au));if(!t)return"no-target";
+t.querySelectorAll("["+P+"]").forEach(e=>e.remove());const d=D.createElement("div");d.setAttribute(P,k);t.appendChild(d);for(let j=0;j<3;j++)d.style.height=Math.max(0,d.offsetHeight+ +v-t.scrollHeight)+"px";return t.scrollHeight},
+sk=x=>{const m=mn(),u=q(I1).filter(sh),l=u[u.length-1];m.scrollTop=x==="end"&&l?l.getBoundingClientRect().bottom-m.getBoundingClientRect().top-m.clientTop+m.scrollTop-m.clientHeight:+x;return Math.round(m.scrollTop)},
 mk=t=>!t||/^[\p{L}\p{N}]/u.test(t)?"-":String.fromCodePoint(t.codePointAt(0)),
 tag=t=>D.getElementsByTagName(t).length,
-st=x=>[Math.round(performance.now()/1000),D.visibilityState,mk(D.title),n(x),tag("*"),D.images.length,tag("svg"),tag("canvas"),n("blur"),n("anim"),n("scroller"),left(),devicePixelRatio,innerWidth,innerHeight].join("|");
-return String(c==="struct"?st(x):c==="count"?n(x):c==="apply"?ap(x):c==="cleanup"?cl():c==="rects"?rc(x):"unknown:"+c)})
+st=x=>[Math.round(performance.now()/1000),D.visibilityState,mk(D.title),n(x),tag("*"),D.images.length,tag("svg"),tag("canvas"),q("*").filter(bd).length,n("anim"),n("scroller"),left(),devicePixelRatio,innerWidth,innerHeight].join("|");
+return String(c==="struct"?st(x):c==="count"?n(x):c==="apply"?ap(x):c==="cleanup"?cl():c==="rects"?rc(x):c==="list"?q("*").filter(au).map(e=>rw("auto",e)).join(";"):c==="pad"?pd(x):c==="seek"?sk(x):c==="unpad"?(q("["+P+"]").forEach(e=>e.remove()),q("["+P+"]").length):"unknown:"+c)})
```

`struct` が返す 15 欄の並びと意味は前回と同じ（9 欄目のぼかしの件数は `bd` で直に数える）。`rects` と `list` は、要素の矩形・DPR・画像の実寸・`scrollHeight` に加えて、要素がどの `data-region` の中かを末尾の欄で返す。

実タブ（cmux の eval）に打つ版は、全部入りの版から採らなかった試作（`doc-scroll`・`virtual-item`・`virtual-region`）と `seek` を外し、(b) に与える大きさを丸めない content-box の値に替えて 3,639 バイトにした（替えたわけは「予定からずれたこと」）。全部入りの版からの差分:

```diff
@@ -1,43 +1,33 @@
 (function(c,x){
-const A="data-mem-probe",S=A+"-scroller",V=A+"-virtual",Z=A+"-size",Hk=A+"-h",P=A+"-spacer",D=document,cs=getComputedStyle,
+const A="data-mem-probe",S=A+"-scroller",Z=A+"-size",Hk=A+"-h",P=A+"-spacer",D=document,cs=getComputedStyle,
 q=s=>[...D.querySelectorAll(s)],sh=e=>e.getClientRects().length>0,
 au=e=>/auto|scroll/.test(cs(e).overflowY),sc=e=>au(e)&&e.scrollHeight>e.clientHeight+1,
 bd=e=>{const s=cs(e);return(s.backdropFilter||s.webkitBackdropFilter||"none")!=="none"},
-M='main[data-region="main"]',G="div:has(>div>"+M+")",mn=()=>D.querySelector(M),
+M='main[data-region="main"]',
 up=e=>{for(e=e.parentElement;e;e=e.parentElement)if(au(e))return e;return D.scrollingElement},
 ms=l=>{l.forEach(e=>e.setAttribute(S,e.scrollTop))},
 I1="[data-stream-group]>*",I2="[data-report-region]",
 hk=u=>{const s=u[0]&&up(u[0]),h=s&&s.getAttribute(Hk);return h&&Math.abs(s.scrollHeight-h)>1?[s]:null},
 cv=()=>{const u=q(I1+","+I2).filter(sh);return hk(u)||u.filter(e=>cs(e).contentVisibility!=="auto")},
-vf=k=>()=>{const u=q(k).filter(sh),b=hk(u);if(b)return b;if(!u.length)return[];const s=up(u[0]),r=s===D.scrollingElement?{top:0,bottom:innerHeight}:s.getBoundingClientRect(),
-v=u.map((e,i)=>{const g=e.getBoundingClientRect();return g.bottom>r.top&&g.top<r.bottom?i:-1}).filter(i=>i>=0),lo=v.length?v[0]-1:1/0,hi=v.length?v[v.length-1]+1:-1;
-return u.filter((e,i)=>(i<lo||i>hi)&&!e.hasAttribute(V))},
-sz=(Y,f)=>l=>{if(l[0]){const s=up(l[0]);s.getAttribute(Hk)||s.setAttribute(Hk,s.scrollHeight)}return l.map((e,i)=>{const g=e.getBoundingClientRect();e.setAttribute(Y,i);return"["+Y+'="'+i+'"]{'+f(Math.round(g.width),Math.round(g.height))+"}"}).join("")},
-vm=sz(V,(w,h)=>"box-sizing:border-box!important;width:"+w+"px!important;height:"+h+"px!important;contain:strict!important"),
+sz=(Y,f)=>l=>{if(l[0]){const s=up(l[0]);s.getAttribute(Hk)||s.setAttribute(Hk,s.scrollHeight)}return l.map((e,i)=>{const g=e.getBoundingClientRect(),s=cs(e),p=k=>parseFloat(s["padding"+k])+parseFloat(s["border"+k+"Width"]);e.setAttribute(Y,i);return"["+Y+'="'+i+'"]{'+f(g.width-p("Left")-p("Right"),g.height-p("Top")-p("Bottom"))+"}"}).join("")},
 R={none:[()=>[],""],
 scroller:[()=>q("*").filter(sc),"["+S+"]{overflow:hidden!important}",ms],
 "scroller-main":[()=>q(M).filter(sc),"["+S+"]{overflow:hidden!important}",ms],
 "scroller-rest":[()=>q("*").filter(e=>sc(e)&&!e.matches(M)),"["+S+"]{overflow:hidden!important}",ms],
 anim:[()=>D.getAnimations().filter(a=>a instanceof CSSAnimation),"*,*::before,*::after{animation:none!important}"],
-"doc-scroll":[()=>{const m=mn();if(!m)return[];for(let e=m;e&&e!==D.documentElement;e=e.parentElement)if(au(e))return[m];const r=D.scrollingElement;return r.scrollHeight>r.clientHeight+1?[]:[m]},
-G+"{height:auto!important}"+M+"{overflow-x:clip!important;overflow-y:visible!important;container-type:normal!important}[data-region=character],[data-region=sidebar]{position:sticky!important;top:0;align-self:start;height:var(--layout-grid-height)!important}[data-region=dispatch]{position:sticky!important;bottom:0;z-index:1}"+G+"::before{position:fixed!important}",
-l=>{ms(l);const t=l[0]&&l[0].scrollTop;setTimeout(()=>{D.scrollingElement.scrollTop=t},0)}],
-"content-vis":[cv,I1+","+I2+"{content-visibility:auto!important}",sz(Z,(w,h)=>"contain-intrinsic-size:auto "+w+"px auto "+h+"px!important")],
-"virtual-item":[vf(I1),"["+V+"]>*{display:none!important}",vm],
-"virtual-region":[vf(I2),"["+V+"]>*{display:none!important}",vm]},
+"content-vis":[cv,I1+","+I2+"{content-visibility:auto!important}",sz(Z,(w,h)=>"contain-intrinsic-size:auto "+w+"px auto "+h+"px!important")]},
 I=x=>R[x]?[x]:[],
 els=x=>I(x).flatMap(i=>R[i][0]().map(e=>[i,e])),
 n=x=>els(x).length,
-left=()=>q("style["+A+"],["+S+"],["+V+"],["+Z+"],["+Hk+"]").length,
-cl=()=>{q("style["+A+"]").forEach(s=>s.remove());q("["+V+"],["+Z+"],["+Hk+"]").forEach(e=>{e.removeAttribute(V);e.removeAttribute(Z);e.removeAttribute(Hk)});q("["+S+"]").forEach(e=>{const t=+e.getAttribute(S);e.removeAttribute(S);if(e.scrollTop!==t)e.scrollTop=t});return left()},
+left=()=>q("style["+A+"],["+S+"],["+Z+"],["+Hk+"]").length,
+cl=()=>{q("style["+A+"]").forEach(s=>s.remove());q("["+Z+"],["+Hk+"]").forEach(e=>{e.removeAttribute(Z);e.removeAttribute(Hk)});q("["+S+"]").forEach(e=>{const t=+e.getAttribute(S);e.removeAttribute(S);if(e.scrollTop!==t)e.scrollTop=t});return left()},
 ap=x=>{cl();const s=D.createElement("style");s.setAttribute(A,x);s.textContent=I(x).map(i=>{const[f,t,m]=R[i];return t+(m&&m(f())||"")}).join("\n");D.head.appendChild(s);return n(x)},
 rg=e=>{const r=e.closest("[data-region]");return r?r.getAttribute("data-region"):"-"},
 rw=(i,e)=>{const r=e.getBoundingClientRect();return[i,Math.round(r.width),Math.round(r.height),devicePixelRatio,e.naturalWidth??"",e.naturalHeight??"",e.scrollHeight,rg(e)].join("|")},
 rc=x=>els(x).filter(([,e])=>e instanceof Element).map(([i,e])=>rw(i,e)).join(";"),
 pd=x=>{const[k,v]=x.split(" "),r=D.querySelector('[data-region="'+k+'"]'),t=r&&(r.matches(M)?r:[...r.querySelectorAll("*")].find(au));if(!t)return"no-target";
 t.querySelectorAll("["+P+"]").forEach(e=>e.remove());const d=D.createElement("div");d.setAttribute(P,k);t.appendChild(d);for(let j=0;j<3;j++)d.style.height=Math.max(0,d.offsetHeight+ +v-t.scrollHeight)+"px";return t.scrollHeight},
-sk=x=>{const m=mn(),u=q(I1).filter(sh),l=u[u.length-1];m.scrollTop=x==="end"&&l?l.getBoundingClientRect().bottom-m.getBoundingClientRect().top-m.clientTop+m.scrollTop-m.clientHeight:+x;return Math.round(m.scrollTop)},
 mk=t=>!t||/^[\p{L}\p{N}]/u.test(t)?"-":String.fromCodePoint(t.codePointAt(0)),
 tag=t=>D.getElementsByTagName(t).length,
 st=x=>[Math.round(performance.now()/1000),D.visibilityState,mk(D.title),n(x),tag("*"),D.images.length,tag("svg"),tag("canvas"),q("*").filter(bd).length,n("anim"),n("scroller"),left(),devicePixelRatio,innerWidth,innerHeight].join("|");
-return String(c==="struct"?st(x):c==="count"?n(x):c==="apply"?ap(x):c==="cleanup"?cl():c==="rects"?rc(x):c==="list"?q("*").filter(au).map(e=>rw("auto",e)).join(";"):c==="pad"?pd(x):c==="seek"?sk(x):c==="unpad"?(q("["+P+"]").forEach(e=>e.remove()),q("["+P+"]").length):"unknown:"+c)})
+return String(c==="struct"?st(x):c==="count"?n(x):c==="apply"?ap(x):c==="cleanup"?cl():c==="rects"?rc(x):c==="list"?q("*").filter(au).map(e=>rw("auto",e)).join(";"):c==="pad"?pd(x):c==="unpad"?(q("["+P+"]").forEach(e=>e.remove()),q("["+P+"]").length):"unknown:"+c)})
```

素の中身の疑似セッションの確かめ（tag `p4n`）は、全部入りの版の `sz` の行を実タブの版の `sz` の行に差し替えて打った（`virtual-item`・`virtual-region` はこの差し替えでは打っていない）。

### memprobe.sh

```bash
#!/bin/bash
# 描画メモリ（vmmap の面の行）を、候補の除去の前後と、中身の高さを振った各点で読む。
# 使い方:
#   memprobe.sh confirm <tag> <target> <role> <delegated> <rounds> <candidates...>
#     rounds の組を巡回する。済んだ回（最後の前・後・戻しの9回の読みがすべて前面の回）は飛ばすので、止まったら同じ命令で続きから打てる
#   memprobe.sh step <run> <target> <role> <delegated> <candidate>
#   memprobe.sh sweep <tag> <target> <from> <to> <刻み>
#   memprobe.sh pad <target> <region> <px>      region は data-region の値（main・sidebar・character）
#   memprobe.sh unpad <target>
#   memprobe.sh seek <target> <px|end>          メインビューの領域の scrollTop を置く。end は流れの最後の項目の下端を表示の下端に合わせる
#   memprobe.sh rects <run> <target> <candidate>
#   memprobe.sh list <run> <target>               overflow-y が auto・scroll の要素を全部
#   memprobe.sh struct <target> [candidate]
#   memprobe.sh read <run> <target> <role> <delegated> <candidate> <stage> <k>
#   memprobe.sh cleanup <target>                  注入・属性・空きを外す
# target は surface:<n>（cmux の実タブ）か pseudo:<port>（pseudo.mjs の保持役）。宛先に依るものは target() の表だけが持つ。
# tag は - を含めない（analyze.py が <tag>-<候補>-<k> で読む）。
# 書き先はシェルの検査が読めるよう、絶対パスのリテラルで書く（put() と init()）。
set -u
C=/Applications/cmux.app/Contents/Resources/bin/cmux
export CMUX_QUIET=1
J="$(< /tmp/memprobe/probe.js)"
CMUX_EVAL_MAX=3800

target() {
  T=$1
  # ROW は awk -v で渡り、-v は \ をエスケープとして読むので、括弧は [(] [)] で書く
  case "$T" in
    surface:*) W=m ROW='^owned unmapped [(]graphics[)]' EVAL=eval_cmux PIDS=pids_cmux ;;
    pseudo:*) W=s ROW='^IOSurface ' EVAL=eval_pseudo PIDS=pids_pseudo ;;
    *) echo "unknown target: $T" >&2; exit 2 ;;
  esac
  if [ "$W" = m ] && [ "$(printf '(%s)("struct","virtual-region")' "$J" | wc -c)" -gt "$CMUX_EVAL_MAX" ]; then
    event - - "probe-too-large"
    echo "probe.js is too large for cmux eval" >&2
    exit 5
  fi
}

eval_cmux() { "$C" browser --surface "$T" eval "$1" 2>&1; }

eval_pseudo() {
  curl -s -m 120 -H "x-memprobe-token: $(< /tmp/memprobe/pseudo.token)" --data-binary "$1" "http://127.0.0.1:${T#pseudo:}/eval" || printf 'Error: curl'
}

pids_cmux() {
  "$C" top --all --processes --format tsv 2>/dev/null |
    awk -F'\t' -v s="$T" '$4=="process" && $6==s && $7 ~ /WebKi/ {print $5"\t-"; exit}'
}

pids_pseudo() { curl -s -m 10 -H "x-memprobe-token: $(< /tmp/memprobe/pseudo.token)" "http://127.0.0.1:${T#pseudo:}/pids"; }

put() {
  case "$W-$1" in
    m-samples) cat >> /tmp/memprobe/samples-m.tsv ;;
    s-samples) cat >> /tmp/memprobe/samples-s.tsv ;;
    m-surfaces) cat >> /tmp/memprobe/surfaces-m.tsv ;;
    s-surfaces) cat >> /tmp/memprobe/surfaces-s.tsv ;;
    m-events) cat >> /tmp/memprobe/events-m.tsv ;;
    s-events) cat >> /tmp/memprobe/events-s.tsv ;;
    *-elements) cat >> /tmp/memprobe/elements.tsv ;;
  esac
}

vm() {
  case "$W" in
    m) vmmap "$1" > /tmp/memprobe/vm-m.txt 2>/dev/null ;;
    s) vmmap "$1" > /tmp/memprobe/vm-s.txt 2>/dev/null ;;
  esac
}

js() {
  local i r
  for i in 1 2 3 4 5 6; do
    r=$($EVAL "($J)(\"$1\",\"${2:--}\")")
    case "$r" in
      Error*) sleep 0.5 ;;
      *) printf '%s' "$r"; return 0 ;;
    esac
  done
  printf 'ERR'
  return 1
}

etime_s() {
  ps -o etime= -p "$1" | tr -d ' ' |
    awk -F'[-:]' '{ if (NF==4) print $1*86400+$2*3600+$3*60+$4; else if (NF==3) print $1*3600+$2*60+$3; else print $1*60+$2 }'
}

now() { date +%Y-%m-%dT%H:%M:%S; }
pressure() { sysctl -n kern.memorystatus_vm_pressure_level; }

event() { printf '%s\t%s\t%s\t%s\t%s\n' "$(now)" "$1" "$T" "$2" "$3" | put events; }

surfaces_of() {
  awk -v sid="$1" -v re="$ROW" '
    function b(x,  u, v) { u = substr(x, length(x)); v = x + 0
      if (u == "K") return v * 1024; if (u == "M") return v * 1048576; if (u == "G") return v * 1073741824; return v }
    $0 ~ re && /\[/ {
      s = $0; sub(/^[^[]*\[/, "", s); sub(/\].*$/, "", s); split(s, f, " ")
      p = "-"; if ($0 ~ /PURGE=/) { p = $0; sub(/^.*PURGE=/, "", p); p = substr(p, 1, 1) }
      printf "%s\t%.0f\t%.0f\t%.0f\t%.0f\t%s\n", sid, b(f[1]), b(f[2]), b(f[3]), b(f[4]), p
    }' "$2"
}

footprint_of() {
  awk 'function b(x,  u, v) { u = substr(x, length(x)); v = x + 0
      if (u == "K") return v * 1024; if (u == "M") return v * 1048576; if (u == "G") return v * 1073741824; return v }
    /^Physical footprint:/ { printf "%.0f", b($3); exit }' "$1"
}

read_once() {
  local run=$1 role=$2 del=$3 cand=$4 stage=$5 k=$6
  local p pid cpid ts pl st fp cfp sid up vmf
  p=$($PIDS)
  pid=${p%%$'\t'*}
  cpid=${p#*$'\t'}
  case "$pid" in '' | *[!0-9]*) event "$run" "$cand" "no-pid"; return 1 ;; esac
  ts=$(now)
  pl=$(pressure)
  st=$(js struct "$cand") || { event "$run" "$cand" "struct-failed"; return 1; }
  up=$(etime_s "$pid")
  sid="$ts-$pid-$W-$k"
  vm "$pid"
  vmf=/tmp/memprobe/vm-$W.txt
  fp=$(footprint_of "$vmf")
  [ -n "$fp" ] || { event "$run" "$cand" "vmmap-failed"; return 1; }
  surfaces_of "$sid" "$vmf" | put surfaces
  if [ "$W" = s ]; then
    cfp=$(vmmap --summary "$cpid" 2>/dev/null | awk 'function b(x,  u, v) { u = substr(x, length(x)); v = x + 0
      if (u == "K") return v * 1024; if (u == "M") return v * 1048576; if (u == "G") return v * 1073741824; return v }
      /^Physical footprint:/ { printf "%.0f", b($3); exit }')
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$sid" "$run" "$ts" "$pid" "$up" "$T" "$role" "$del" "$cand" "$stage" "$k" "$fp" "$pl" "$(printf '%s' "$st" | tr '|' '\t')" "${cfp:-0}" | put samples
  else
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$sid" "$run" "$ts" "$pid" "$up" "$T" "$role" "$del" "$cand" "$stage" "$k" "$fp" "$pl" "$(printf '%s' "$st" | tr '|' '\t')" | put samples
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

to_elements() {
  local run=$1 r=$2
  [ -n "$r" ] && [ "$r" != ERR ] || return 0
  printf '%s\n' "$r" | tr ';' '\n' | awk -F'|' -v run="$run" -v s="$T" -v ts="$(now)" 'NF>1 {print run"\t"ts"\t"s"\t"$1"\t"NR"\t"$2"\t"$3"\t"$4"\t"$5"\t"$6"\t"$7"\t"$8}' | put elements
}

rects() { to_elements "$1" "$(js rects "$2")"; }
list() { to_elements "$1" "$(js list)"; }

step() {
  local run=$1 role=$2 del=$3 cand=$4 pres chk left
  [ "$(pressure)" = 1 ] || { event "$run" "$cand" "pressure-$(pressure)-abort"; return 2; }
  if [ "$cand" = none ]; then pres=1; else pres=$(js count "$cand"); fi
  [ "$pres" = ERR ] && { event "$run" "$cand" "count-failed"; return 0; }
  rects "$run" "$cand"
  if [ "$pres" = 0 ]; then event "$run" "$cand" "absent"; return 0; fi
  event "$run" "$cand" "present-$pres"
  reads "$run" "$role" "$del" "$cand" before
  chk=$(js apply "$cand")
  if [ "$chk" != 0 ]; then
    event "$run" "$cand" "ineffective-$chk"
    js cleanup > /dev/null
    return 0
  fi
  event "$run" "$cand" "applied"
  sleep 30
  reads "$run" "$role" "$del" "$cand" after
  left=$(js cleanup)
  event "$run" "$cand" "restored-left-$left"
  sleep 30
  reads "$run" "$role" "$del" "$cand" restored
}

front() {
  [ "$(js struct - | cut -d'|' -f2)" = visible ] && return 0
  event "$1" - "not-visible-abort"
  return 3
}

complete() {
  awk -F'\t' -v r="$1" '$2==r {t[++n]=$10; v[n]=$15} END {
    if (n < 9 || t[n] != "restored") exit 1
    for (i = n - 8; i <= n; i++) if (v[i] != "visible") exit 1
  }' "/tmp/memprobe/samples-$W.tsv"
}

wait_pressure() {
  local i
  for i in $(seq 1 20); do
    [ "$(pressure)" = 1 ] && return 0
    [ "$i" = 1 ] && event "$1" - "pressure-$(pressure)-wait"
    sleep 30
  done
  return 2
}

confirm() {
  local tag=$1 role=$2 del=$3 rounds=$4 r c run
  shift 4
  event "$tag" - "confirm-start-$rounds-[$*]"
  for r in $(seq 1 "$rounds"); do
    for c in "$@"; do
      run="$tag-$c-$r"
      complete "$run" && continue
      wait_pressure "$run" || { event "$run" "$c" "pressure-abort"; return 2; }
      front "$run" || return 3
      step "$run" "$role" "$del" "$c" || return $?
    done
  done
  event "$tag" - "confirm-done"
}

pad_to() {
  local run=$1 region=$2 px=$3 got
  got=$(js pad "$region $px")
  event "$run" - "pad-$region-$px-reached-$got"
  case "$got" in '' | *[!0-9]*) event "$run" - "pad-miss"; return 4 ;; esac
  [ $((got - px)) -le 1 ] && [ $((px - got)) -le 1 ] && return 0
  event "$run" - "pad-miss"
  return 4
}

sweep() {
  local tag=$1 from=$2 to=$3 by=$4 h run
  event "$tag" - "sweep-start-$from-$to-$by"
  for h in $(seq "$from" "$by" "$to"); do
    run="$tag-h$h"
    wait_pressure "$run" || { event "$run" - "pressure-abort"; return 2; }
    pad_to "$run" main "$h" || return 4
    sleep 10
    rects "$run" scroller-main
    reads "$run" sweep - - sweep
  done
  event "$tag" - "sweep-done"
}

init() {
  [ -s /tmp/memprobe/samples-m.tsv ] || printf 'sid\trun\tts\tpid\tproc_uptime_s\tsurface\trole\tdelegated\tcandidate\tstage\tk\tfootprint_bytes\tpressure\tpage_uptime_s\tvisibility\ttitle_mark\tcheck_count\tn_el\tn_img\tn_svg\tn_canvas\tn_backdrop\tn_anim\tn_scroller\tprobe_left\tdpr\tvw\tvh\n' > /tmp/memprobe/samples-m.tsv
  [ -s /tmp/memprobe/samples-s.tsv ] || printf 'sid\trun\tts\tpid\tproc_uptime_s\tsurface\trole\tdelegated\tcandidate\tstage\tk\tfootprint_bytes\tpressure\tpage_uptime_s\tvisibility\ttitle_mark\tcheck_count\tn_el\tn_img\tn_svg\tn_canvas\tn_backdrop\tn_anim\tn_scroller\tprobe_left\tdpr\tvw\tvh\tcontent_footprint_bytes\n' > /tmp/memprobe/samples-s.tsv
  [ -s /tmp/memprobe/surfaces-m.tsv ] || printf 'sid\tvirtual\tresident\tdirty\tswapped\tpurge\n' > /tmp/memprobe/surfaces-m.tsv
  [ -s /tmp/memprobe/surfaces-s.tsv ] || printf 'sid\tvirtual\tresident\tdirty\tswapped\tpurge\n' > /tmp/memprobe/surfaces-s.tsv
  [ -s /tmp/memprobe/elements.tsv ] || printf 'run\tts\tsurface\tcandidate\tidx\tcss_w\tcss_h\tdpr\tnat_w\tnat_h\tscroll_h\tregion\n' > /tmp/memprobe/elements.tsv
  return 0
}

init
case "${1:-}" in
  confirm) target "$3"; confirm "$2" "${@:4}" ;;
  step) target "$3"; step "$2" "${@:4}" ;;
  sweep) target "$3"; sweep "$2" "${@:4}" ;;
  pad) target "$2"; pad_to pad "$3" "$4" ;;
  seek) target "$2"; r=$(js seek "$3"); event seek - "seek-$3-at-$r"; echo "$r" ;;
  unpad) target "$2"; js unpad; echo ;;
  rects) target "$3"; rects "$2" "$4" ;;
  list) target "$3"; list "$2" ;;
  struct) target "$2"; js struct "${3:--}"; echo ;;
  read) target "$3"; read_once "$2" "${@:4}" ;;
  cleanup) target "$2"; js cleanup; js unpad; echo ;;
  *) sed -n '2,18p' "$0"; exit 1 ;;
esac
```

### analyze.py

```python
"""memprobe.sh の TSV から、候補ごとの差・漂い・ノイズフロアと、中身の高さを振った各点の面を導く。

使い方（読む書き手は環境変数 MEMPROBE_WRITER。既定 m = 実タブ、s = 疑似セッション）:
  python3 -I analyze.py significant <tag>   差がノイズフロアと漂いを超えた候補の id を空白区切りで出す
  python3 -I analyze.py table <tag>         候補ごとの差の表（Markdown）
  python3 -I analyze.py surfaces <run>      前後で消えた・現れたサーフェス（大きさごと）
  python3 -I analyze.py elements <tag>      候補の要素の矩形から見込む層の大きさ
  python3 -I analyze.py sweep <tag>         中身の高さごとの面の数・最大の面と、全高の見込みとの合い
  python3 -I analyze.py check               読み取りの件数と記録の健全性

書き手 s の F は GPU と WebContent の Physical footprint の和（FG・FC が内訳）。
"""

import csv
import os
import statistics
import sys
from collections import Counter, defaultdict

DIR = "/tmp/memprobe/"
MIB = 1048576
METRICS = ("G", "GN", "A", "F", "FG", "FC")
DIFF_METRICS = METRICS + ("Gmin",)
SIGNAL_METRICS = ("G", "Gmin", "A")
MIN_EFFECT = MIB
READS_PER_STAGE = 3
ONE_SURFACE_TOLERANCE = 0.02
TILE_RANGE = (3.4 * MIB, 4.2 * MIB)
WRITER = os.environ.get("MEMPROBE_WRITER", "m")


def rows(name):
    try:
        with open(DIR + name, newline="") as f:
            return list(csv.DictReader(f, delimiter="\t"))
    except FileNotFoundError:
        return []


def load(writers=(WRITER,)):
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
        r["FG"] = int(r["footprint_bytes"])
        r["FC"] = int(r.get("content_footprint_bytes") or 0)
        r["F"] = r["FG"] + r["FC"]
        r["surf"] = surf
    return samples


def mib(x):
    return f"{x / MIB:+.1f}" if x is not None else "-"


def plain(x):
    return f"{x / MIB:.1f}"


def stage_stats(samples, run, stage):
    got = sorted((r for r in samples if r["run"] == run and r["stage"] == stage), key=lambda r: r["ts"])[-READS_PER_STAGE:]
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
    ups = [int(r["page_uptime_s"]) for st in (b, a, z) for r in st["reads"]]
    res["reloaded"] = any(y < x for x, y in zip(ups, ups[1:]))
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


def results_of(tag):
    samples = load()
    return [r for r in (run_result(samples, x) for x in runs_of(samples, tag)) if r]


def noise(results, tag):
    nf = {}
    nones = [r for r in results if cand_of(tag, r["run"]) == "none" and not r["reloaded"]]
    for m in DIFF_METRICS:
        nf[m] = max((abs(r["d" + m]) for r in nones), default=None)
    return nf, len(nones)


def significant(tag):
    results = results_of(tag)
    nf, _ = noise(results, tag)
    out = []
    for r in results:
        c = cand_of(tag, r["run"])
        if c == "none" or r["reloaded"] or not r["run"].endswith("-1"):
            continue
        for m in SIGNAL_METRICS:
            if nf[m] is None:
                continue
            if abs(r["d" + m]) > max(nf[m], abs(r["z" + m]), MIN_EFFECT):
                out.append(c)
                break
    print(" ".join(out))


def table(tag):
    results = results_of(tag)
    nf, n_none = noise(results, tag)
    print(f"ノイズフロア（none の差の絶対値の最大、{n_none} 回）: " + " / ".join(f"{m} {plain(nf[m]) if nf[m] is not None else '-'}" for m in DIFF_METRICS) + " MiB")
    print()
    print("| 回 | 隠れ | 前 G | 後 G | 差 G | 漂い G | 差 Gmin | 漂い Gmin | 差 A | 漂い A | 差 F | 漂い F | 差 F の内訳（GPU / WebContent） | 前の範囲 G | 後の範囲 G |")
    print("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |")
    for r in results:
        b, a = r["before"], r["after"]
        print(
            f"| {r['run'][len(tag) + 1:]} | {'Y' if r['hidden'] else 'N'} | {plain(b['G'])} | {plain(a['G'])} | {mib(r['dG'])} | {mib(r['zG'])} | {mib(r['dGmin'])} | {mib(r['zGmin'])} | {mib(r['dA'])} | {mib(r['zA'])} | {mib(r['dF'])} | {mib(r['zF'])} | {mib(r['dFG'])} / {mib(r['dFC'])} | {plain(b['G_range'][0])}〜{plain(b['G_range'][1])} | {plain(a['G_range'][0])}〜{plain(a['G_range'][1])} |"
        )
    reloaded = [r["run"] for r in results if r["reloaded"]]
    if reloaded:
        print()
        print("読み直しの回（前・後・戻しのあいだにページの経過秒が減った。集計から外す）: " + ", ".join(reloaded))
    by_cand = defaultdict(list)
    for r in results:
        if r["hidden"] or r["reloaded"]:
            continue
        by_cand[cand_of(tag, r["run"])].append(r)
    print()
    print("読みのどれかが隠れていた回と、読み直しの回は下の集計から外す。")
    print()
    print("| 候補 | 回数 | 差 G の中央値 | 差 G の範囲 | 差 Gmin の中央値 | 差 A の中央値 | 差 A の範囲 | 差 F の中央値 | 差 F の内訳の中央値（GPU / WebContent） | 漂い G の最大 |")
    print("| --- | ---: | ---: | --- | ---: | ---: | --- | ---: | --- | ---: |")
    for c, rs in by_cand.items():
        dg = [r["dG"] for r in rs]
        da = [r["dA"] for r in rs]
        med = lambda k: mib(statistics.median([r[k] for r in rs]))
        print(
            f"| {c} | {len(rs)} | {med('dG')} | {mib(min(dg))}〜{mib(max(dg))} | {med('dGmin')} | {med('dA')} | {mib(min(da))}〜{mib(max(da))} | {med('dF')} | {med('dFG')} / {med('dFC')} | {mib(max((r['zG'] for r in rs), key=abs))} |"
        )


def median_read(stats, metric="G"):
    reads = sorted(stats["reads"], key=lambda r: r[metric])
    return reads[len(reads) // 2]


def live(surf):
    return [s for s in surf if int(s["dirty"]) + int(s["swapped"]) > 0]


def surfaces(run):
    samples = load()
    res = run_result(samples, run)
    if not res:
        print("no result")
        return
    b = median_read(res["before"], "GN")
    a = median_read(res["after"], "GN")
    key = lambda s: (int(s["virtual"]), s["purge"])
    cb = Counter(key(s) for s in live(b["surf"]))
    ca = Counter(key(s) for s in live(a["surf"]))
    gone = cb - ca
    came = ca - cb
    fmt = lambda c: ", ".join(f"{v / MIB:.2f}M({p})×{n}" for (v, p), n in sorted(c.items(), key=lambda kv: -kv[0][0])) or "なし"
    print(f"消えた: {fmt(gone)}")
    print(f"現れた: {fmt(came)}")
    print(f"消えた計 {sum(v * n for (v, _), n in gone.items()) / MIB:.1f} MiB / 現れた計 {sum(v * n for (v, _), n in came.items()) / MIB:.1f} MiB")


def layer_bytes(w, h, dpr):
    px_w = round(w * dpr)
    row = -(-px_w * 4 // 256) * 256
    return row * round(h * dpr)


def elements(tag):
    got = [r for r in rows("elements.tsv") if r["run"].startswith(tag + "-") and r["run"].endswith("-1")]
    seen = set()
    print("| 候補 | 要素 | 領域 | CSS の大きさ | 層の見込み（MiB） | 画像の実寸 | デコードの見込み（MiB） | スクロールの高さ |")
    print("| --- | ---: | --- | --- | ---: | --- | ---: | ---: |")
    for r in got:
        key = (r["candidate"], r["idx"])
        if key in seen:
            continue
        seen.add(key)
        w, h, dpr = int(r["css_w"]), int(r["css_h"]), float(r["dpr"])
        nat = f"{r['nat_w']}×{r['nat_h']}" if r["nat_w"] else "-"
        dec = f"{int(r['nat_w']) * int(r['nat_h']) * 4 / MIB:.1f}" if r["nat_w"] else "-"
        print(f"| {r['candidate']} | {r['idx']} | {r['region']} | {w}×{h} | {layer_bytes(w, h, dpr) / MIB:.1f} | {nat} | {dec} | {r['scroll_h'] or '-'} |")


def sweep(tag):
    samples = load()
    els = {r["run"]: r for r in rows("elements.tsv") if r["candidate"] == "scroller-main"}
    runs = []
    for r in samples:
        if r["stage"] == "sweep" and r["run"].startswith(tag + "-h") and r["run"] not in runs:
            runs.append(r["run"])
    print("| 中身の高さ | 面の数 | 最大の面（MiB） | 全高の見込み（MiB） | 合い | 3.4〜4.2MiB の面 | G | 面（MiB、大きい順の8枚） |")
    print("| ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |")
    for run in sorted(runs, key=lambda x: int(x[len(tag) + 2 :])):
        st = stage_stats(samples, run, "sweep")
        rd = median_read(st, "G")
        sizes = sorted((int(s["virtual"]) for s in live(rd["surf"])), reverse=True)
        e = els.get(run)
        exp = layer_bytes(int(e["css_w"]), int(e["scroll_h"]), float(e["dpr"])) if e else None
        biggest = sizes[0] if sizes else 0
        tiles = sum(1 for v in sizes if TILE_RANGE[0] <= v <= TILE_RANGE[1])
        fit = "-" if exp is None else ("1枚" if any(abs(v - exp) <= exp * ONE_SURFACE_TOLERANCE for v in sizes) else ("タイル" if tiles >= 2 else "どちらでもない"))
        print(f"| {e['scroll_h'] if e else run[len(tag) + 2:]} | {len(sizes)} | {plain(biggest)} | {plain(exp) if exp else '-'} | {fit} | {tiles} | {plain(rd['G'])} | {', '.join(plain(v) for v in sizes[:8])} |")


def check():
    for w in ("m", "s"):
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
    elif cmd == "check":
        check()
    elif cmd == "elements":
        elements(sys.argv[2])
    elif cmd == "sweep":
        sweep(sys.argv[2])
```

### pseudo.mjs

```js
// 疑似セッションのページを Playwright の WebKit（1612x960・DPR 2）で開いたまま持ち、memprobe.sh の式を受けて評価する保持役。
// 使い方: node /tmp/memprobe/pseudo.mjs <port> [場面]
// 受けるのは 127.0.0.1 だけで、見出し x-memprobe-token が /tmp/memprobe/pseudo.token と一致する要求だけ。
//   POST /eval  本文の式を page.evaluate して文字列で返す
//   GET  /pids  GPU と WebContent の pid をタブ区切りで返す
// SIGTERM・SIGINT・30 分の無通信で、ブラウザと起こした tsukumo を閉じて終わる。読み・待ち・当て外しの手順は持たない。
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"

import { webkit } from "<作業ツリー>/node_modules/playwright-core/index.mjs"
import {
  openPage,
  settlePage,
  SKIP_REVEAL_KEY,
} from "<作業ツリー>/scripts/capture/lib/capture-page.ts"
import { launchFakeScene } from "<作業ツリー>/scripts/capture/lib/fake-scene-launch.ts"
import {
  sceneEndTarget,
  sceneEventTimeoutMs,
  watchSceneEvents,
} from "<作業ツリー>/scripts/capture/lib/scene-end.ts"
import { readSceneSession } from "<作業ツリー>/scripts/capture/lib/scene-session.ts"

const REPO = "<作業ツリー>"
const FIXED = "2026-01-15T01:00:00Z"
const IDLE_MS = 30 * 60 * 1000
const port = Number(process.argv[2])
const scene = process.argv[3] ?? "report-tool"
if (!Number.isInteger(port) || port <= 0) {
  process.stderr.write("usage: node /tmp/memprobe/pseudo.mjs <port> [scene]\n")
  process.exit(2)
}

function helperPids() {
  try {
    const out = execFileSync(
      "pgrep",
      ["-fl", "ms-playwright/webkit-.*com.apple.WebKit.(GPU|WebContent)"],
      { encoding: "utf8" },
    )
    return new Map(
      out
        .split("\n")
        .filter(Boolean)
        .map((line) => [
          Number(line.split(" ")[0]),
          line.includes("WebKit.GPU") ? "gpu" : "content",
        ]),
    )
  } catch {
    return new Map()
  }
}

mkdirSync("/tmp/memprobe/room", { recursive: true })
const home = mkdtempSync("/tmp/memprobe/home-")
const userHome = mkdtempSync("/tmp/memprobe/user-")
const token = randomBytes(24).toString("hex")
writeFileSync("/tmp/memprobe/pseudo.token", token, { mode: 0o600 })
writeFileSync("/tmp/memprobe/pseudo.pid", String(process.pid))

const launched = await launchFakeScene({
  cwd: "/tmp/memprobe/room",
  scene,
  home,
  extraEnv: {
    TSUKUMO_VIEW_PORT: process.env.MEMPROBE_VIEW_PORT ?? "47394",
    TSUKUMO_CHARACTER: path.join(REPO, "characters", "tsukumo"),
    TSUKUMO_FIXED_CLOCK: FIXED,
    TZ: "Asia/Tokyo",
    HOME: userHome,
  },
})
let browser
let server
let closing = false
async function shutdown(reason, code = 0) {
  if (closing) return
  closing = true
  process.stderr.write(`pseudo: closing (${reason})\n`)
  server?.close()
  await browser?.close().catch(() => undefined)
  launched.close()
  rmSync("/tmp/memprobe/pseudo.pid", { force: true })
  rmSync("/tmp/memprobe/pseudo.token", { force: true })
  rmSync(home, { recursive: true, force: true })
  rmSync(userHome, { recursive: true, force: true })
  process.exit(code)
}
process.on("SIGTERM", () => void shutdown("SIGTERM"))
process.on("SIGINT", () => void shutdown("SIGINT"))

try {
  const before = helperPids()
  browser = await webkit.launch({ headless: true })
  const context = await browser.newContext({
    viewport: { width: 1612, height: 960 },
    deviceScaleFactor: 2,
  })
  const page = await context.newPage()
  const stamp = () => new Date().toISOString().slice(11, 19)
  browser.on("disconnected", () =>
    process.stderr.write(`pseudo: ${stamp()} browser disconnected\n`),
  )
  page.on("crash", () => process.stderr.write(`pseudo: ${stamp()} page crashed\n`))
  page.on("close", () => process.stderr.write(`pseudo: ${stamp()} page closed\n`))
  await page.clock.setFixedTime(new Date(FIXED))
  const watch = watchSceneEvents(page)
  await openPage(page, launched.url)
  const reading = readSceneSession(undefined)
  const target = sceneEndTarget(reading.session, scene, undefined)
  if (target) {
    await watch.waitFor(target, {
      scene,
      timeoutMs: sceneEventTimeoutMs(reading.session, scene, undefined, target),
    })
  }
  await page.keyboard.press(SKIP_REVEAL_KEY)
  await settlePage(page).catch(() => page.waitForTimeout(1500))
  await page.waitForTimeout(3000)
  const started = [...helperPids()].filter(([pid]) => !before.has(pid))
  const gpu = started.filter(([, kind]) => kind === "gpu").map(([pid]) => pid)
  const content = started.filter(([, kind]) => kind === "content").map(([pid]) => pid)
  if (gpu.length !== 1 || content.length !== 1) {
    throw new Error(
      `helper processes are ambiguous: gpu=${gpu.join(",")} content=${content.join(",")}`,
    )
  }
  const pids = `${gpu[0]}\t${content[0]}`

  let idle = setTimeout(() => void shutdown("idle"), IDLE_MS)
  server = createServer((req, res) => {
    clearTimeout(idle)
    idle = setTimeout(() => void shutdown("idle"), IDLE_MS)
    if (req.headers["x-memprobe-token"] !== token) {
      res.writeHead(403).end("Error: token")
      return
    }
    if (req.method === "GET" && req.url === "/pids") {
      res.writeHead(200).end(pids)
      return
    }
    if (req.method === "POST" && req.url === "/eval") {
      const chunks = []
      req.on("data", (chunk) => chunks.push(chunk))
      req.on("end", () => {
        page
          .evaluate(Buffer.concat(chunks).toString("utf8"))
          .then((value) => res.writeHead(200).end(String(value)))
          .catch((error) => res.writeHead(500).end(`Error: ${error.message.split("\n")[0]}`))
      })
      return
    }
    res.writeHead(404).end("Error: not found")
  })
  server.listen(port, "127.0.0.1", () =>
    process.stdout.write(
      `pseudo: ready port=${port} scene=${scene} gpu=${gpu[0]} content=${content[0]}\n`,
    ),
  )
} catch (error) {
  process.stderr.write(`pseudo: failed ${error.message}\n`)
  await shutdown("failed", 1)
}
```

### survey.sh

```bash
#!/bin/bash
# 場面ごとに保持役を起こし、メインビューの領域の中身の高さと、仮想スクロールの単位の数・位置だけを読む。文面は読まない。
# 使い方: survey.sh <port> <scene...>
set -u
port=$1
shift
Q='(()=>{const m=document.querySelector("main[data-region=main]");const r=m.getBoundingClientRect();const f=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length).map(e=>{const g=e.getBoundingClientRect();return Math.round(g.top-r.top)+"+"+Math.round(g.height)});const a=f("[data-stream-group]>*"),b=f("[data-report-region]");return "sh="+m.scrollHeight+" ch="+m.clientHeight+" items="+a.length+"["+a.join(",")+"] regions="+b.length+"["+b.join(",")+"]"})()'
for scene in "$@"; do
  node /tmp/memprobe/pseudo.mjs "$port" "$scene" > /tmp/memprobe/survey.log 2>&1 &
  for i in $(seq 1 120); do
    grep -qE 'pseudo: (ready|failed|closing)' /tmp/memprobe/survey.log && break
    sleep 1
  done
  if grep -q 'pseudo: ready' /tmp/memprobe/survey.log; then
    printf '%s %s\n' "$scene" "$(curl -s -m 30 -H "x-memprobe-token: $(< /tmp/memprobe/pseudo.token)" --data-binary "$Q" "http://127.0.0.1:$port/eval")"
  else
    printf '%s failed\n' "$scene"
  fi
  kill "$(< /tmp/memprobe/pseudo.pid)" 2>/dev/null
  wait
done
```
