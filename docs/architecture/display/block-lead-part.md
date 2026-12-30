# 部品を足す・外す基準: 主役の図の欄に置く部品

戻り: `docs/architecture/display.md`

ステータス: **正典**。

責務: 主役の図の欄に置く部品（`OptionCompare`・`Decisions`・`Shots`・`Samples`・`CauseChain`・`HaltPoint`・`ReviewFindings`・`TaskGraph`）を足した理由・置ける場所・見え方を撮る場面を持つ。足す・外す基準そのものと「梯子」は `block-criteria.md`。
読む時: 上の部品を足す・直す・外すとき、部品名で主役の欄に指す部品を足すとき。
直す時: 上の部品の項はこのファイルだけを直し、`block-criteria.md` へ書き足さない。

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
