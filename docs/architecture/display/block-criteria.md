# 部品を足す・外す基準

戻り: `docs/architecture/display.md`「部品を足す・外す基準」

**部品の種類・欄・逃げ道の中の記法を足すかは、「読む時間を減らす物差しと線引き」の物差し（読んで分かるまでの時間が短くなるか）で
決める。外すかは使われ方の数で決める**（docs/research/report-block.md 6章、記録の語彙は
`docs/research/report-architecture.md` 6章）。`report` を描く（差し戻されなかった）
たびに、その回に出た部品の種類・既定の値でない部品の欄と、逃げ道（`markdown` の部品）に出た記法の種類（重複無し。同じ種類が
同じレポートに何回出ても1回と数える）を `~/.tsukumo/report-usage/<YYYY-MM-DD>.jsonl` に1行記録する。
逃げ道に出た記法は3つに分けて持つ: **部品のある記法**（表・箇条書き・`note` など、逃げ道の外側
〔HTML の容れ物の中でないところ〕に出たもの）・**同じ部品のある記法が HTML の容れ物
（`<details>` / `<div>`）の中に出たもの**（複数の部品を畳む・並べるのは逃げ道の役目なので、
差し戻しではなく別に数える）・**部品の無い記法**（`svg`・`dl`・引用・区切り線・`<details>` そのものなど。
部品に当てはまらないので昇格のきっかけになる）。知らない種類で境界で落とした部品の数も同じ行に足す。

行は版を持ち、版ごとに次の数と真偽値を足した（欄の名前と形は `src/server/report/core/usage/report-usage.ts` が持つ）:

- 版4: `files` に `modified` の項目があるか（`hasModifiedFiles`。版42で書くのをやめた）・
  `beforeAfter` か `image` の部品があるか（版25から `compare` か `image`。欄の名前は `hasComparisonOrImage`。この2つは集計が読まない）・`task` を渡した最終レポートか
- 版5: 段1の図（`image`・`mermaid`・`graph`・`svg`。`beforeAfter` の側を含む。版25から `compare` の側）があるか、
  このターンにメインが画像のファイルを `Read` したのに `image` の部品が無かったか（サブエージェントの `Read` は数えない）
- 版6: `figure` の欄の種類と、`none` のときの理由。部品の種類・欄・段1の図・画像の有無を `figure` の図も含めて数える
- 版7: 強調の数（インラインコードの中は数えない）と、`graph` のエッジ・ラベルの無いエッジ・ノードの数（複数あれば最大）
- 版8: `checks` に `unobserved`（前の `unverified`）の行があるかと、その全部に確かめ方があるか
- 版9: `task` の報告の種類と終わり方、`favor` が空でないか、本文に URL か `path:line` があるか `code` の部品に `path` があるか
- 版10: 行が2つ以下の表が1つでもあるか
- 版11・12: `stats` の `series` / `better` と、`aside` が空でない部品を部品の欄で数える（行の形は版10と同じ）
- 版13: セクションごとの形の名前、形の名前が許さない部品を使ったセクションの数、許さない組ごとの数（「形の名前の照合」）
- 版14: `report` の引数の字数（JSON にした字数。全体と最上位の欄ごと）。差し戻しの行にも入る。字数だけで中身は持たない。
  受け付けも差し戻しも、モデルが書いた生の引数の字数。差し戻しの行は handler の差し戻しだけでなく、結果が `isError` で返った `report` の呼び出しすべてに付く
  （形の検査で落ちた呼び出しは、handler に届かなかったものも、handler で組んだ値が落ちたものも理由が `tool-error`。
  引数が読めなくても字数は数える）
- 版15: `beforeAfter` の画像の側に `region` が付いた回を、部品の欄 `beforeAfterRegion` で数える（行の形は版14と同じ。版25から `compare` の画像の側を `compareRegion` で数える）
- 版16: 差し戻しのあとの出し直しで、渡さずに直前の差し戻しから引き継いだ欄の名前（`inheritedFields`）。受け付けと差し戻しの両方の行に入る。
  引数の字数は渡した欄だけを数え、引き継いだ欄の字数は持たない（直前の差し戻しの行の欄ごとの字数から出せる）
- 版17: 版17〜41の行は型の渡し方 `reportSchema` を持つ。版42で欄ごと消した
- 版18: 逃げ道の記法を構文木（mdast）で数える（行の形は版17と同じ。版17以前の行とは数え方が違う。
  インラインコードの中の `<div>` で容れ物の深さが狂わず、ブラウザが記法として描かない形は数えない）
- 版19: セクションごとに出た部品の種類（`sectionBlockKinds`。`sectionShapeTags` と同じ並び）、`list` の style の集合（`listStyles`）、
  `mermaid` の図種の集合（`mermaidKinds`）、駆動（`driver`。`sdk` か `fake`）。受け付けと差し戻しの両方の行に `driver` が入る。
  集計スクリプトは疑似セッションの行（`driver` が `fake`、版18以前は `sessionId` が `fake-session`）を既定で除き、`--include-fake` で含める
- 版20: `keyFigures` が1つ以上あるか（`hasKeyFigures`）、`keyFigures` が無いのに結論の文（インラインコードの外）に数が3つ以上あるか
  （`conclusionNumbersWithoutKeyFigures`）。受け付けの行だけに入る。差し戻しにはせず、28日の数を見てから差し戻すか決める
- 版21: 通した `report` が当たった数えるだけの条（`REPORT_REJECTION_MODES` が `count` の条）の名前を、差し戻しの行と同じ形の
  `kind: "counted"` の行に書く。集計スクリプトは差し戻しの表に混ぜず、「数えるだけの条 × 回数」の表に出す
- 版22: 差し戻しの行に、同じセッションの次の `report` の呼び出しの結果 `nextCall`（その呼び出しの差し戻しの理由と引数の字数。
  受け付けなら理由は空）を持たせる。次が来ないまま記録を閉じた行は持たない。集計は「差し戻しの理由 × 直り率」の表に、
  次の呼び出しで同じ理由が出なかった割合と直した呼び出しの字数の中央値を出し、`nextCall` の無い行は分母から外す
- 版23: 受け付けの行に、`body` の型つきフェンスのうち読めずに素のコードブロックへ落としたものの数 `brokenFenceCount` を持たせる。
  差し戻しにはしない。`body` の無い回は 0（いまの `report` は `body` を受けないので、旧い記録の行だけが 0 でない値を持ちうる）
- 版29: 受け付けの行に、報告のパターン `pattern`（`REPORT_PATTERNS` の14値）を持たせる。`src/server/report/core/usage/report-pattern.ts` の
  `reportPatternOf` が、主役の欄の種類・図を置かない理由・`task` の終わり方だけから導き、本文は読まない。描画と差し戻しはこの値で
  分岐しない（ADR 0112 論点 4）。集計は「報告のパターン × レポート数」と「報告のパターン × 報告の種類」の2つの表を出し、分母は
  `pattern` を記録した行（版28以前の行は外す）。`task` の無いレポートは種類を `none` として数える。
  選択肢の比較（`OptionCompare`）だけは、採用か不採用の印を持つ案があるか（`reportFigureOf` の戻り値の `decided`）も導出の材料にし、
  印があれば `decision`、無ければ `proposal` にする。主役の欄の種類 `figureKind` の値に `optionCompare` が加わるが、欄と数え方は変わらないので版は同じ。
  決定の一覧（`Decisions`）を足して `figureKind` の値に `decisions` が加わり、導出は常に `decision` にする。版は同じ。
  確認済みの場面（`Shots`）を足して `figureKind` の値に `shots` が加わり、導出は `Compare`・`Picture` と同じく `change` にする。版は同じ。
  計測値の分布（`Samples`）を足して `figureKind` の値に `samples` が加わり、導出は `measurement` にする。版は同じ。
  原因の連鎖（`CauseChain`）を足して `figureKind` の値に `causeChain` が加わり、導出は `diagnosis` にする。版は同じ。
  停止の状況（`HaltPoint`）を足して `figureKind` の値に `haltPoint` が加わり、導出は終わり方によらず `halt` にする。版は同じ。
  タスクの依存図（`TaskGraph`）を足して `figureKind` の値に `taskGraph` が加わり、導出は `tasks` にする。版は同じ。
  レビューの指摘（`ReviewFindings`）を足して `figureKind` の値に `reviewFindings` が加わり、導出は `review` にする（ADR 0136）。版は同じ
- 版33: 部品の欄に `claimsQuestion`・`claimsSource` を足し、出典の有無に `Claims` の `source` と本文を含める（節に加えて主役の欄の部品も見る）。
  主役の欄の種類 `figureKind` の値に `claims` が加わり、導出は `research` にする
- 版34: 部品の欄に `samplesOrderAxis`（`Samples` の `axis` が `order`）・`samplesSecondTarget`（`Samples` の `target` が2本）を足す
- 版35: 部品の欄に `timelineTone`（`Timeline` の行に `tone` を書いた）を足す
- 版36: 部品の欄に `samplesBetter`（`Samples` に `better` を書いた）を足す
- 版37: 部品の欄に `haltPointSteps`（`HaltPoint` に `steps` を書いた）を足す
- 版38: 部品の欄に `decisionsReasonOmitted`（`Decisions` の項目に `reason` を省いたものがある）を足す
- 版39: `kind: "gate-refused"` の行を足す。差し戻し・拒否・1ターン1回の上限で通した回を、時刻・セッションID・関所（`source`）・理由の名前・呼び手（`role`）・種類（`mode`: `reject`・`pass-by-cap`）だけで1行にする。本文・コマンド・セリフの文面は持たない
- 版40: `kind: "report"` の行から `brokenFenceCount` を外し、引数の欄の字数と引き継ぎの欄の名前から `body` を外す（ADR 0168）
- 版41: `a2ui` の版の `sections`・`figure`・`retrospective` の字数を、旧い引数の形でなく部品の JSON の長さで数える。版40以前の行のこの3欄とは比べない（ADR 0169）
- 版42: `hasModifiedFiles` と `reportSchema` の欄を書かなくする
- 版43: 1枚目のスライドの `visual` に置いた `heat` つきの `Table` を主役に数える。`figureKind` の値に `table` が加わり、導出は `measurement` にする。
  版42以前の行では、この置き方は `none`（`unrecorded`）で、導出も `none`
- 版44: 部品の欄に `procedureResult`（`Procedure` の手順に `result` を書いた）と `procedureDuration`（`duration` を書いた）を足し、
  `figureKind` と `pattern` の値に `procedure` が加わる（ADR 0189）
- 版は上げずに任意の欄 `toolErrorFields`: 理由が `tool-error` の差し戻しの行に、形の検査で落ちた欄を `{ field, code }` の並びで持たせる。
  `field` は zod の `issues[].path` を `.` でつなぎ配列の添字を `n` に畳んだもの、`code` は `issues[].code`。結果の本文から取れたときだけ持ち、`message` と値は残さない。
  `a2ui` の版の部品の一覧が構造の規約に外れた差し戻しは、理由が `a2ui-structure` だけ（版39から。以前は `tool-error` も付けて二重に数えていた）で、`field` は違反の JSON Pointer を同じ形に畳んだもの、`code` は違反の種類

4版以降の真偽値と数は、部品の欄とは別で外す基準の対象にしない。

数えるだけで差し戻しにはしない。中身は一切持たない
——数と名前だけ（`docs/coding-standards.md`「会話内容の扱い」）。書くのは
`src/server/report/adapter/report-usage-log.ts`、何を1行にするかは `src/server/report/core/usage/report-usage.ts` が持つ。

**集計するスクリプトは `scripts/runtime/report-block-usage.ts`**（`node scripts/runtime/report-block-usage.ts
--days <日数>`、既定28日）。部品の種類・部品の欄・逃げ道の記法（外・容れ物の中・部品の無い記法）ごとのレポート数と、上の版ごとの数の表を、
全レポートと task の最終レポートのそれぞれについて出す。各表の分母はその欄を記録した版以降の行（欄を足す前後で使われ方を見比べるため）。
`report` が差し戻されたときも同じファイルに1行書く（時刻・セッションID・差し戻しの種類の名前・引数の字数だけで、本文も文面も持たない）。
集計は「差し戻しの種類 × 回数」の表で、割合は `report` の呼び出し（受け付け＋差し戻し）の数に対して出す。
よく当たる規則は欄の形や説明で防ぎ、当たらない規則は削る判断に使う。

- **足すきっかけ**: 部品の無い記法の同じ種類が、直近2週間（14日）のレポートの3%以上に出たら、
  部品に上げるタスクを立てる。**数が届かないことは足さない理由にならない**（書くのが重い記法は、
  速く分かる内容でも使われない）
- **容れ物の判断**: 部品のある記法が容れ物の中に出た数を見て、`<details>` / `div` の使われ方
  （畳む・並べる）を判断する。足す・外す基準の対象にはしない
- **外す基準**: 部品の種類か部品の欄が、直近4週間（28日）で0回だった。数が決めるので、あとの判断は
  「タスクを立てるかどうか」だけになる。**`markdown`（逃げ道そのもの）は外す基準の対象にしない**
  ——逃げ道を無くす話は部品の一覧の増減とは別の議論になる
- 版7・版9・版10の数（強調・ラベルの無いエッジ・種類ごとに必須の部品が無い割合・2行以下の表）は、28日の数で差し戻さないと決めた（数と理由は `reading-time.md`「28日の数で決めた差し戻し」）

## 名前と値の対の部品

設定・環境・前提のように、見出し行の要らない名前と値の対（行が少ないもの）は `DescriptionList`（項目は `term`・`description`）で書く。
2 列の `table` や `list` の項目の `label` では書かない（表の見出し行や箇条の印が要らない場面でも付くため）。
列が 3 つ以上か見出し行が要るなら `table`、段階ごとに文が要る一本道は `list` の `flow`。`list` の `label` は箇条の中の名前を言うときだけ使う。
`DescriptionList` は `Section.children` に置け、`Report.figure` には置けない。字は他の内容部品と同じインラインの記法（inline code・太字・リンク）だけ。

## 作業の手順の部品

並びの形が似た5つは、何が中身かで言い分ける。

- `list` の `flow`: 番号の丸と、段階ごとに文が要る一本道。段階の順そのものが中身で、状態を持たない
- `list` の `check`: 済み・未了の印だけの並び（確かめる項目・残りの作業）。`done` を省いた項目は中黒（ADR 0182）。順・補足・出力を持たない
- `Trace`: 作業でした手の経過（調べた順・試した順）。行ごとに1行の題（`title`）・状態（`status`。`ok` 通過 / `ng` 失敗 / `notStarted` 未着手）・題の下の補足（`supplement`。所要・差分の行数・場所）・開いて見る出力（`output`。記法を通さない字）を持つ
- `Timeline`: 時刻や所要の区間を軸の上に並べる。いつ・どれだけ掛かったかが中身
- `Procedure`: 読み手が実行する手順。手順ごとにコマンド・成功時の見え方・失敗時の対処を持つ。流れが `Graph`・`Code`・`Table` に分かれ、手順ごとにコマンドと失敗時の対処を持つ欄が無いため部品に上げた（梯子の 4。ADR 0189）。場面は `a2ui-procedure`・`a2ui-procedure-failed`

検証の結果は `checks` に書き、`Trace` の行に同じ検証を書いて二重にしない。`Trace` は入れ子を持たず、深い経過は `Section` を分けるか `fold` で畳む。
`Trace` は `Section.children` に置け、`Report.figure` には置けない。

| 材料                                                                   | 部品                    |
| ---------------------------------------------------------------------- | ----------------------- |
| 読み手がこれから実行する手順で、コマンド・成功時・失敗時のどれかがある | `Procedure`             |
| 途中まで実行し、残りを読み手が続ける手順                               | `Procedure`（`result`） |
| 順番だけに意味があり、1項目が1文で足りる                               | `list` の `ordered`     |
| 仕組みや処理の段階の説明（実行しない）                                 | `list` の `flow`        |
| 作業で実行し終えた手の順と成否、その出力                               | `Trace`                 |
| 道筋が2つ以上に分かれる・合流する                                      | `Graph`                 |
| 停止した位置・原因・残したもの・再開の条件                             | `HaltPoint`             |
| この作業を終えるために利用者に頼む操作                                 | お願い（`favor`）       |

条件が合うときだけ行う手順（`when`）と、前の手順へ戻る動き（`backTo`）は `Procedure` の欄で書く。主役の欄にもセクションにも置け、図でない部品なので読みやすさの指標の図の部品には数えない。

## 小さな図の並びの部品

- `ChartGrid`: 同じ物差しで測った図（`bar` か `line`）を 2〜6 個、目盛りを揃えて格子に並べる。図ごとの大小を形で比べるのが中身で、
  `Row` に `chart` を並べると目盛りが揃わないため部品に上げた（梯子の 4。理由は `chart-block.md` の `ChartGrid` の項）。
  `Section.children` に置け、`Report.figure` には置けない。見え方は疑似セッションの場面 `a2ui-chart-grid` で撮る

## 選択肢の比較・決定の一覧・確認済みの場面・計測値の分布・原因の連鎖・停止の状況・タスクの依存図の部品

- `OptionCompare`: 案を 2〜4 件、観点ごとの値と推奨か採否の印で比べる（案が列・観点が行）。同じ案の情報が `Compare`・`Picture`・`Matrix`・`Options` に分かれ、
  案ごとに読み合わせが要るため部品に上げた（梯子の 4。ADR 0112 論点 6）。欄と必須の条件は `section-and-block.md` の `OptionCompare` の項。
  `Section.children` と `Report.figure` の両方に置ける。図でない部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）には数えない。
  見え方は疑似セッションの場面 `a2ui-option-compare`（主役の欄・画像つきの 3 案・推奨）と `a2ui-option-compare-decided`（セクション・画像なしの 4 案・採否）で撮る
- `Decisions`: 論点ごとの採った案・理由・退けた案・決定者を、1 論点 1 行の 4 列の表に並べる。論点が複数あると `Options` が論点の数だけ要り、決定者の欄も無いため部品に上げた
  （梯子の 4。ADR 0112 論点 6）。
  理由 `reason` を省ける欄にしたのは、見比べで書き手が材料に無い採用の理由を不採用の案の理由から作ったため（梯子の 3。ADR 0133）。
  採った案を案の記号と短い名前の対（`adopted`）にし、退けた案にも記号を足したのは、決定の文に記号・名前・詳細が詰まって表の列で読めなかったため（梯子の 3。ADR 0143）。
  欄と必須の材料は `section-and-block.md` の `Decisions` の項、描く側が決めることは `block-field.md` の `decisions` の項。
  `Section.children` と `Report.figure` の両方に置ける。図でない部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）には数えない。
  見え方は疑似セッションの場面 `a2ui-decisions`（主役の欄・5 つの論点・決定者の 3 値・記号つきの案の 2 論点と記号の無い案の 3 論点・利用者が理由を省いた 1 件〔理由の記録なしは出ない〕）と
  `a2ui-decisions-writer`（セクション・書き手だけの 3 行・記号の無い案だけ・退けた案のある理由の省略 1 件〔理由の記録なしが出る〕と退けた案の無い理由の省略 1 件）で撮る
- `Shots`: 撮って確かめた場面を 2〜8 件、場面の名前・撮った幅・結果つきで並べる。`Picture` を `Grid` に並べる形では場面の名前・幅・結果が説明の文に埋もれ、
  確かめた場面の数と結果を一覧で読めないため部品に上げた（梯子の 4。ADR 0112 論点 6）。欄と必須の材料・置く場所の決まりは `section-and-block.md` の `Shots` の項。
  `Section.children` と `Report.figure` の両方に置ける。画像の部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）に数える。
  見え方は疑似セッションの場面 `a2ui-shots-change`（前後の対を主役の欄・6 場面をセクション）と `a2ui-shots-new-screen`（主役の欄に置いた新しい画面）で撮る
- `Samples`: 同じ対象を繰り返し測った値（3〜60 件）を点で並べ、中央値と目標の線（2 本まで。目標と前回など）を重ねる。既定は値の軸に点を積み、
  `axis` が `order` なら横に測った回の順・縦に値を取って何回目が外れたかを見せる。`Plot` の数直線は 2〜6 行、ヒストグラムは 21 行以上で、
  その間の回数に当たる形と、目標の線を重ねる欄が無いため部品に上げた（梯子の 4。ADR 0112 論点 6）。測った順の軸と 2 本目の線は、見比べで何回目が外れたかと前回との距離が図から読めなかったため足した（梯子の 3）。
  欄と必須の材料は `section-and-block.md` の `Samples` の項、描く側が決めることは `block-field.md` の `samples` の項。
  `Section.children` と `Report.figure` の両方に置ける。図の部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）に数える。
  見え方は疑似セッションの場面 `a2ui-samples`（1 本の目標の旧い形に `better` を書いて外れを塗った 10 回を主役の欄・目標の無い 20 回と、測った順の軸に目標と前回を重ねて `better` で外れを塗った 20 回、同じ 20 回を値の軸に積んだ形をセクション）で撮る
- `CauseChain`: 症状から根本の原因までの連鎖を、段階ごとの根拠と確度で縦の線に並べ、対処と除外した仮説を添える。診断が `Graph`・`Table`・`Trace`・`Claims` に分かれ、
  連鎖の段階ごとに根拠と確度を持つ欄が無いため部品に上げた（梯子の 4。ADR 0112 論点 5・6）。欄と必須の材料・描く順は `section-and-block.md` の `CauseChain` の項。
  `Section.children` と `Report.figure` の両方に置ける。図でない部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）には数えない。
  見え方は疑似セッションの場面 `a2ui-cause-chain`（3 段階の連鎖と対処と除外した仮説を主役の欄・確定でない段階を含む 2 段階をセクション）で撮る
- `HaltPoint`: 途中で止めた位置・原因と根拠・残したものと戻したもの・再開の条件を、名前と値の対の縦の並びで決まった順に置く。中断の報告が「狙いと今」の `Compare` と `Trace` に分かれ、
  戻したものと再開の条件の配置先が無いため部品に上げた（梯子の 4。ADR 0112 論点 5・6）。
  省ける欄 `steps`（段階の並び）は、見比べで書き手が主役の外に段階の並びを `ItemList`・`Svg` で描き直したため足した（梯子の 3）。
  欄と必須の材料は `section-and-block.md` の `HaltPoint` の項、描く側が決めることは `block-field.md` の `haltPoint` の項。
  `Section.children` と `Report.figure` の両方に置ける。図でない部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）には数えない。
  見え方は疑似セッションの場面 `a2ui-halt-point`（終わり方が `stopped` で、4 段階のうち 3 段階目で停止した帯つきの停止の状況を主役の欄・お願いの選択肢を最下部）で撮る
- `ReviewFindings`: コードレビューの指摘を、重さ・題・場所・内容・再現・扱いの 1 件 1 枚のカードで重さの順の群に並べ、頭に重さごとの件数と割合、末尾に見送りを添える。
  レビューの結果が `Graph` で代用され、場所・重さ・再現が図の下に散ったため部品に上げた（梯子の 4。ADR 0136）。
  欄と入力の検査は `section-and-block.md` の `ReviewFindings` の項、描く側が決めることは `block-field.md` の `reviewFindings` の項。
  `Section.children` と `Report.figure` の両方に置ける。図でない部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）には数えない。
  見え方は疑似セッションの場面 `a2ui-review-findings`（重大 2・軽微 2・見送り 1 を主役の欄・直した指摘を含む 2 件をセクション）で撮る
- `TaskGraph`: 登録したタスクの ID と依存の対を受け、依存の深さの列にカードを並べ、題・難しさ・ループ可・状態の印はタスクの保存先から描く。`Graph` と `Table` では題と状態を書き手が写し、
  保存先の状態とずれるため部品に上げた（梯子の 4。ADR 0112 論点 6・10）。欄と入力の検査は `section-and-block.md` の `TaskGraph` の項、描き方は `block-field.md` の `taskGraph` の項。
  `Section.children` と `Report.figure` の両方に置ける。図の部品なので、読みやすさの指標の図の部品（内容部品の表 `LEAF_COMPONENTS` の `diagram`）に数える。
  見え方は疑似セッションの場面 `a2ui-task-graph`（依存のある 5 件を主役の欄）と `a2ui-task-graph-unlisted`（保存先に無い ID を含む 3 件をセクション）で撮る
- 図の部品の形の一覧（`DIAGRAM_FIGURE_SCHEMAS`）に入れず、部品名で主役の欄に指す部品を足すときは、`NON_DIAGRAM_PLACED_KINDS` に `kind` を足し、報告のパターンの導出（`reportPatternOf` の対応表か分岐）、
  主役の欄の説明の句の対応表（`LEAD_PART_USES`）、対応する種類の `REQUEST_TEMPLATES` の第一候補をそろえる（対応する種類が無い部品は、第一候補に足さず `templateMissesOf` の外れの条件で除く。ADR 0112 論点 9）

## 部品を並べる配置の部品

- `Row`: 2〜4 個を1行で読み比べる（左に数と段落、右にコードなど）。器が 760px 以下なら縦に積む
- `Grid`: 同格の部品（数の札・短い表・図・`Card`）を、器の幅に合わせて段に折り返して並べる。子は2つ以上で、列の数は書き手が書かず描く側が決める。
  長い段落とコードは格子の外に置く（縛りの検査は無く、カードが言う）。全幅に出したい部品も格子の外に置く
- 目盛りを揃えて比べる図の並びは、`Row`・`Grid` ではなく `ChartGrid`（上の項）

`Grid` の決定は ADR 0065（`docs/architecture/adr/0065-report-grid-layout-part.md`）。

## 行内の印

文中に付ける印を 4 種だけ持つ。書き手は色も座標も書かない（読み方と畳みは `src/shared/report/inline-mark.ts`）。
置けるのは `text` の部品・`list` の項目・`table` のセル・結論で、inline code の中は読まない。

| 印                    | 書式                                                                                                                                             | 畳んだ素の文字                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| 前後の差              | `{{A → B}}`（A・B は空でなく、それぞれ幅 16 まで〔半角 1・全角 2〕。矢印はちょうど 1 つ。印は折り返さないので、幅 360 に収まる短い語か数に限る） | `A → B`                                |
| 折れ線                | `{{spark: n n n}}`（数が 2〜12 個。区切りは空白かカンマ）                                                                                        | 最小〜最大を 8 段階に写した `▁▂▃▄▅▆▇█` |
| 5 のうち 3 のような帯 | `{{a / b}}`（a ≤ b、b は 0 でない）                                                                                                              | `a/b`                                  |
| 出典の番号札          | `{{cite: id …}}`（id は `sources` の id で、1 つ以上。2 つ以上は空白かカンマで区切る）                                                           | 空（番号は描く側が初出の順に振る）     |

出典の番号札だけは置ける欄が違い、結論に置けず、`text` の部品・`list` の項目・`table` のセルと行の詳細・`claims` の claim・basis・source・`causeChain` の症状・段階・対処の `text` と `evidence`・`procedure` の `detail` と `remedy` に置く（ADR 0078 論点2）。
番号に触れるか焦点を当てると、出典の題と URL のカードが出る。カードは全体が1つのリンクで、押すと出典を新しいタブで開く。番号を押すと末尾の「出典」の一覧の行へ飛ぶ。

HTML の字として埋める部品（`htmlInline`）と、結論を 1 行の平文で残す場所は、印を畳んだ素の文字で出す。
`arrow-in-prose` は印の中の矢印を数えない。

書式に当たらない `{{`（閉じない・数が足りない・a が b より大きい・矢印が 0 個か 2 個以上など）は壊れた印で、畳みも描画もせず字のまま残す。
壊れた印は差し戻しの条 `broken-inline-mark` で数える。**`count`（ADR 0028）で、差し戻さず `kind: "counted"` の行に名前だけ残す。**
除外の上限は 0 で、根拠の行は `docs/history/decision.md`「adr/0028 追記 差し戻しの条ごとの根拠」にある。

## 形の名前の照合

（以前の見出しは「形の札の照合」。ADR 0038 がこの句で引く）

形の名前は旧い `sections` のセクションの欄の仕組みで、`components` の `Section` は形の名前を持たない（常に `unspecified`。ADR 0038）。
使われ方の記録は新しい行の形の名前を `unspecified` 固定で書き、形の名前が許さない部品は数えない（`forbiddenShapeSectionCount` は 0、`forbiddenShapeBlocks` は空。ADR 0043 論点 3）。

過去の行（版13から）の列は残してあり、集計は読み戻せる。セクションの `shapeTag`（`docs/glossary.md`「形の名前」）ごとに許さない部品を照合する表と関数は外した。
照合は差し戻さず、記録で数えるだけだった（ADR 0028 の「順位違反はまず記録で数える」に倣う）。

## 図の決定表

`plot` の申告（列の型・行の数・`relation`）と利用者の図の既定から形と必須の注記を決める行の並びは、
`src/shared/report/figure-decision.ts` の `FIGURE_DECISION_ROWS` が正典で、上から当てて最初に当たった行を採り、どれにも当たらなければ `table`（注記は `unitInHeader`）にする。
図派は「図派」の列、文派は「文派」の列の形を採る。必須の注記は種類だけで、差や割合の値は組まない。
書き手の `form` が下の「置かない形」に当たれば採らずに決定表の形で描く。図派・文派のどちらの既定で決めた形とも違う形は、描ければ通す。`auto`・`table` でない `form` が「置かない形」に当たるか、写せずに表に落ちるときは `undrawn-plot-form` で差し戻す。
基数の境は `CARDINALITY_BOUNDS` の 1 か所に集めた目安で、実証された閾値ではない。
決定表が `bar`・`line`・`pie` を返した `plot` は、`plotChartOf`（`src/shared/report/plot-chart.ts`）が既存の `chart` の部品へ写して描く（始まりと終わりの量の `range` は `span`、前と後の量の `change` の `line` は `slope`、写せない申告は表）。量の列の `name` が系列名になるので、系列が1つの `bar`・`line` では値の軸の題として軸の端に出る（`chart-block.md`）。
`numberLine`・`bullet` を返した `plot` は、`plotGaugeOf`（`src/shared/report/plot-gauge.ts`）が `number-line`・`bullet` のフェンスへ写す（bullet の区間は申告に無いので 0 から目標までの 1 つ。写せない申告は表）。座標と色は書き手に開かず、描画側が決める。値の列の名前（量の名前と単位）は、目盛りの数と分けて軸の右端の下の別の行に出る（数直線も bullet も同じ）。目標・上限に対する値は、場面 `report-plot-target` で 1 対ずつの形が読めると確かめた（2 つの値の合計と上限は 1 枚の bullet に積めないので、書き手が合計を値の 1 行にする）。
ブラウザは `GaugeBlock`（`gauge-block.tsx`）が自前の SVG で描く。位置は `gauge-layout.ts` が軸の範囲から割合で決め、色は値・点が `--chart-series-1`、区間の帯が `--ink` の 26% の濃淡だけ（定性区間は 1〜5 個で、濃いほうから薄いほうへ）。bullet は目標の印に目標の列の名前と値（`上限 100` など）を、棒の先の下に値を書く。
`plot` の任意の欄 `better`（`up`・`down`）があるときだけ、目標を持つ行ごとに値の字の隣へ達否の印を添える（`up` は値が目標以上、`down` は以下で達成。等しいときも達成）。
印は状態の図柄（✓ は `state-ok`、✕ は `state-ng`。図柄の読み上げは空にし、隣の語が言う）だけを状態の色にし、語と差（値 − 目標を符号つきで。「✕ 未達 −20」「✓ 達成 +20」）は地の字で書く。
判定と語・状態の対応は `Stats` の目標の印と同じ表を引く。`better` を省いた bullet には印を出さない（目標を上限に使う図で、向きを決め打つと誤った ✕ が出るため）。印は図柄のラッパー部品を使うので、SVG に重ねた HTML の層に値の字と同じ割合の位置で置く。
`scatter`・`histogram` を返した `plot` は、`plotScatterOf`（`src/shared/report/plot-scatter.ts`）・`plotHistogramOf`（`src/shared/report/plot-histogram.ts`）が `scatter`・`histogram` のフェンスへ写す。
散布は先頭の量を x、次を y にし、x か y が四分位範囲の 1.5 倍の柵の外にある点を外れ値として名前を添える（外れ値があるのに名前の列が無い申告は表）。
ヒストグラムの階級幅は Freedman–Diaconis の規則（2 × 四分位範囲 × 個数の -1/3 乗）で、階級数は 1〜20、四分位範囲が 0 か全部同じ値なら 1 つ。中央値と範囲は必ず添える。数でない値が混ざる申告は表。
ブラウザは `ScatterBlock`（`scatter-block.tsx`）・`HistogramBlock`（`histogram-block.tsx`）が自前の SVG で描く。横の位置は `scatter-layout.ts`・`histogram-layout.ts` が軸の範囲から割合で決め、色は点・中央値が `--chart-series-1`、ヒストグラムの棒が `--ink` の 26% の濃淡だけ。ヒストグラムは件数の縦軸と階級の境目の目盛りも出す。階級幅は 1・2・5 の 10 の冪倍に切り上げ、境目はその倍数に置く。
量の名前と単位は目盛りの数と分けて軸の端の別の行に置く。散布は y の量の名前を縦軸の上端の上、x の量の名前を横軸の右端の下に置き、ヒストグラムは量の名前を横軸の右端の下、縦軸の上端の上に「件数」を置く（軸の下の注の行は範囲と最多の階級だけ）。ヒストグラム・散布・数直線の置き方は場面 `report-plot-axis-names` で撮る。
散布は外れ値の点だけ濃くして名前を 18 字で切って出し（4 点以上は 3 点までで残りは「ほか N 点」）、ヒストグラムは中央値の縦線と範囲を必ず出す。
この 2 形は描かれた部品が値・外れ値の名前・中央値と範囲を必ず出すので、題の数は数えない。
値の注記は描く側が必ず出す（棒は端の値、折れ線は線端の終点の値と、系列が2つ以上なら系列名〔系列が1つなら系列名は値の軸の題に出る〕、円は項目名と値）。題（`question`）の数は検査しない。
下の 3 つの表は `pnpm run format`（`scripts/document/write-generated-document.ts`）が書き直す。手で直さない。

<!-- figure-decision-table:start -->

| #   | 名前                | 条件                                                              | 図派         | 文派    | 必須の注記          |
| --- | ------------------- | ----------------------------------------------------------------- | ------------ | ------- | ------------------- |
| 1   | `one-value`         | Q が 1 列・1 行                                                   | `text`       | `text`  | `unit`              |
| 2   | `bullet`            | compare、N か O が 1 列・Q が 2 列（値と目標）・1〜6 行           | `bullet`     | `table` | `reference`         |
| 3   | `key-figures`       | Q だけが 2〜4 列・1 行                                            | `stats`      | `stats` | `unit`              |
| 4   | `two-compare`       | compare、N か O が 1 列・Q が 1 列・2 行                          | `bar`        | `text`  | `difference`        |
| 5   | `number-line`       | compare か distribution、Q の 1 列だけ・2〜6 行                   | `numberLine` | `table` | `extremes`          |
| 6   | `part`              | part、N か O が 1 列・Q が 1 列・2〜5 行                          | `bar`        | `table` | `percent`           |
| 7   | `change-two-points` | change、T が 1 列・Q が 1 列・2 行                                | `text`       | `text`  | `differencePercent` |
| 8   | `change-items`      | change、N か O が 1 列・Q が 2 列（前と後）・2〜8 行              | `line`       | `table` | `differencePercent` |
| 9   | `trend`             | trend、T が 1 列・Q が 1〜4 列・5 行以上                          | `line`       | `table` | `trendTitle`        |
| 10  | `range`             | range、N か O が 1 列・Q か T が 2 列（始まりと終わり）・4 行以上 | `bar`        | `table` | `duration`          |
| 11  | `correlate`         | correlate、Q が 2 列・10 行以上                                   | `scatter`    | `table` | `outlier`           |
| 12  | `few-compare`       | compare か rank、N か O が 1 列・Q が 1 列・3〜7 行               | `bar`        | `table` | `extremes`          |
| 13  | `many-rank`         | compare か rank、N か O が 1 列・Q が 1 列・8〜20 行              | `bar`        | `table` | `top`               |
| 14  | `distribution`      | Q が 1 列（N か O は 1 列まで）・21 行以上                        | `histogram`  | `table` | `medianRange`       |

<!-- figure-decision-table:end -->

置かない形（Draco の hard 制約に当たるもの。体裁の好みは入れない）:

<!-- figure-hard-rule-table:start -->

| 名前                  | 置かない形                                                            |
| --------------------- | --------------------------------------------------------------------- |
| `unordered-line`      | T も O も無い申告に line（change の前と後の Q の 2 列は順序に数える） |
| `single-value-figure` | Q が 1 値だけの申告に text・stats・table 以外                         |
| `crowded-pie`         | 4 行以上の申告に pie                                                  |
| `edgeless-graph`      | graph（plot はエッジを申告できない）                                  |

<!-- figure-hard-rule-table:end -->

基数の境:

<!-- cardinality-bound-table:start -->

| 名前             | 値  |
| ---------------- | --- |
| `pair`           | 2   |
| `few`            | 7   |
| `many`           | 20  |
| `partMax`        | 5   |
| `pieMax`         | 3   |
| `keyFiguresMax`  | 4   |
| `numberLineMax`  | 6   |
| `seriesMax`      | 4   |
| `trendMin`       | 5   |
| `changeItemsMax` | 8   |
| `rangeMin`       | 4   |
| `correlateMin`   | 10  |

<!-- cardinality-bound-table:end -->

## 種類ごとの主の図と対の見出し

主の図（`figure`）の型と対の見出しは、報告の種類と終わり方で決まる（ADR 0060 論点 2）。
`REQUEST_TEMPLATES` の第一候補は、`decision`・`structure`・`diagnosis` が `compare` を先頭にする。外れは `template-miss` として数えるだけで、差し戻さない（ADR 0038）。
`decision` の第一候補には選択肢の比較（`optionCompare`）と決定の一覧（`decisions`）も入れ、決定の記録でどちらかを主役に置いても外れと数えない。
`screen`・`work` の第一候補には確認済みの場面（`shots`）も入れ、前後の無い新しい画面で確認済みの場面を主役に置いても外れと数えない。
`research`・`status` の第一候補には計測値の分布（`samples`）も入れ、計測の報告で計測値の分布を主役に置いても外れと数えない。
同じ 2 つの第一候補の先頭には問いごとの所見（全部の項目が問いを持つ `claims`）を置き、調べものの報告で所見の一覧を主役に置いても外れと数えない。
`diagnosis` の第一候補には原因の連鎖（`causeChain`）も入れ、不具合の診断で原因の連鎖を主役に置いても外れと数えない。
停止の状況（`haltPoint`）・手順（`procedure`）・レビューの指摘（`reviewFindings`）は対応する種類を持たないので第一候補には足さず、主役に置いたレポートは種類によらず外れと数えない。
`work`・`status`・`decision` の第一候補の末尾にはタスクの依存図（`taskGraph`）も入れ、タスクを登録した報告でタスクの依存図を主役に置いても外れと数えない。
対にならない題材（調べもの・時間の順・短い答え）は、無理に対へ寄せない。

報告のパターン（`pattern`）は報告の種類とは別の値で、書き手は申告しない。主役の欄の部品から導き、使用記録にだけ残す（版の一覧の版29）。
この節の表と `template-miss` は、パターンと種類の突き合わせが済むまで今のまま残す（ADR 0112 論点 4・9）。

| 報告の種類・終わり方                   | 主の図                          | 対の見出し                             |
| -------------------------------------- | ------------------------------- | -------------------------------------- |
| 画面を変えた（`work`・`screen`）       | 前後の画                        | 前｜後                                 |
| 数を良くした（`work`）                 | 前と後の数を同じ軸の1枚に重ねる | 前｜後                                 |
| 構造を組み替えた（`structure`）        | 前後の構成図                    | 前｜後                                 |
| 不具合を直した（`diagnosis`）          | 前後の画かコードと、原因の流れ  | 前｜後                                 |
| 案を比べて決めた（`decision`）         | 今と採ったあと、案の比べ        | 今｜採ったあと                         |
| 調べて分かった（`research`・`status`） | 分かったことの図が1枚           | 対にしない。行は「問い｜分かったこと」 |
| 時間の順（`timeline`）                 | 時間の図が1枚                   | 対にしない                             |
| 途中で止めた（`stopped`）              | 狙いと今                        | 狙い｜今                               |
| 戻せない操作の前（`awaiting-answer`）  | 今としたあと                    | 今｜したあと                           |
| 作業の名前を持たない短い答え           | 置かない                        | 対にしない                             |

## 見比べで見つかった穴

Claude が書いた HTML と tsukumo の `report` を同じ題材で見比べると、tsukumo で表現できない・粗くなるもの（**穴**）が見つかる。
見比べの手順はスキル `.claude/skills/html-comparison/SKILL.md`（両版を同じ書き手に書かせるのが `scripts/dev/html-comparison-write.ts`、下の型の前4箇条の下書きを出すのが `scripts/capture/compare-html.ts`）、手順の形を決めた経緯は `docs/history/research/html-comparison-method.md`、実績は `docs/history/research/html-comparison-trial.md`。
ここには、見つけた穴をどう扱うかだけを置く。足すかの数と物差しは上の節のとおりで、**この節では新しい基準を作らない**。

### 梯子

穴ごとに、上から順に問い、最初に「はい」になった段に置く。

1. **今の部品・記法で書ける**: 既存の部品と欄で、同じ内容が読んで分かるまでの時間も変わらず書けるか。書けるなら穴ではなく、書き方を試した記録に残すだけで閉じる
2. **規約か道案内で足りる**: 書けるが、書き手が部品を選び損ねているだけか。条（差し戻し）を足さず、`docs/architecture/display.md` の道案内か規約の文で直るか
3. **欄を足す**: 今の部品のまま、欄を1つ足せば表現できるか
4. **部品を足す**: 欄では足りず、部品の種類が要るか。足すかは、部品の無い記法として14日の割合を数える基準（上の「足すきっかけ」）で決める
5. **採らない**: 下の「採らない穴」に当たるか、足しても物差し（読んで分かるまでの時間）が縮まらないか

3と4は、数が届かないことを足さない理由にしない（上の「足すきっかけ」）。数は穴ドラフトの最後の欄に書いて確かめる。

### 穴ドラフトの本文の型

穴1件につきドラフトの課題を1件登録する（`tw new --draft`）。`## 目的・背景` の頭に「見比べで見つかった穴（梯子の段: <番号>（<段の名前>））。」と書き、箇条を次の順に並べる。

- 比べた題材と日付
- Claude 側の部品（HTML のどの部分か。パスか、部品の名前）
- tsukumo で試した書き方（疑似セッションのパスと画像。架空の会話だけで、実物の会話は使わない）
- 起きたこと
- 候補と採らない理由
- 足す基準の数（未計測なら、どの記録をどう数えるか）

### 記録の保存先

穴の状態は Beads のドラフトの課題に残す。ファイルの台帳は作らない。梯子の段が上がる・下がるときはドラフトの本文を直し、
足す・足さないが決まったら普通のタスクに進める（`tw edit`）か `tw done --dropped` で閉じる。

### 採らない穴

次は梯子の5に置き、ドラフトを登録しない。理由は `docs/architecture/adr/0032-free-html-block.md`。

- 書き手が面の色・余白・並べ方を指定するもの（描き方は tsukumo の部品が決める）。
  型のある `row`・`panel` で横に並べる部品と枠の題を選ぶことは、これに当たらない（色・幅・余白・縦に積むかは tsukumo が決める）
- タブ・スクリプトなど、操作で表示が変わるもの
