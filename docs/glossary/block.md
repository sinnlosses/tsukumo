# 用語集: レポートのセクションと部品

ステータス: **正典**。入口は `docs/glossary.md`（用語集の方針と、子のファイルの一覧）。

責務: レポートの本文の組み立ての用語（セクション・スライド・本文の組み方・部品・形の名前・確度つきの主張・選択肢の比較・決定の一覧・確認済みの場面・計測値の分布・原因の連鎖・停止の状況・手順・タスクの依存図・レビューの指摘・欄外注の列・出典の番号札・用語の注）と、メインビューのやり取りの列・質問の選択肢の比較の用語を持つ。
読む時: レポートの本文のセクション・部品とその欄を指す語の表記に迷ったとき。
直す時: この範囲の用語を足す・識別子を変えるとき（用語はこの子に足し、親には足さない）。

## 表示

### セクション

- **英語識別子**: `ReportSection`（`src/shared/report/report-block.ts`。画面に描くセクション）/ `sections`（旧い引数と
  記録の欄）/ `heading`（セクションの見出し）
- **定義**: **レポートの本文を区切る1段**。見出し（`heading`）と、その下に並ぶ部品の並び（`LeafComponent`）を持つ。
  配置は `components` の `Row`・`Grid`・`Card` が持つ。見出しが空のセクションは見出しを描かない
- **注記**: `report` の引数 `components` の `Section` がこの形に写り、セクションが2つ以上なら全部に見出しを付けさせる（無ければ
  差し戻す）。呼び出しをイベントに変える境目（`sdk-report-message.ts` の `reportEvents`）は本文を `components` から
  だけ読み、旧い変種の引数は読まない（`docs/architecture/adr/0168-drop-legacy-report-argument-restore.md`）。形の案は `docs/research/report-block.md`、決定は `docs/architecture/display.md` 4.2。
  本文の組み方が `slides` のセッションでは `Report.children` は `Slide` の ID で、`Section` は書き手の合併に無い
- **避ける言い方**: 節（レポートの区切りを指すとき。文書の見出しを指す「節」は直さない）、章

### スライド

- **英語識別子**: `Slide`（`src/shared/report/a2ui-report-catalog.ts`。`components` の部品）/ `visual`（図か表の部品の ID）/
  `text`（本文の `Paragraph` の ID）/ `details`（畳んだ根拠の部品の ID の並び）
- **定義**: **本文を「見出し＋図か表＋数行の文」で組む1枚**。見出し（`heading`。そのスライドの結論の1文）と、名前つきの欄
  `visual`・`text`・`details` を持ち、地を一段上げた枠に 見出し → `visual` → `text` → 検証の帯 → `details`（閉じた畳み）の順で描く
- **注記**: 描く側は記録の部品（`Section` か `Slide`）で描き分け、`Slide` は見出しつきのセクションに写るので、番号・草稿・演出・
  書き出しはセクションと同じ経路を通る。決定は ADR 0159
- **避ける言い方**: カード（`Card` の部品と紛れる）、ページ、単位（部品の定義の「本文の1単位」と紛れる）

### 本文の組み方

- **英語識別子**: `reportBodyForm`（`SessionDefault` の欄）/ `ReportBodyForm`（型）/ `REPORT_BODY_FORMS`（値の一覧。
  `sections`・`slides`）/ `isReportBodyForm`（`src/shared/session/session-default.ts`）
- **定義**: **レポートの本文をセクションで組むか、スライドの縦の並びで組むかの設定**。新しいセッションの既定の5つ目の欄で、
  `sections` はセクションで組む今の形、`slides` はスライドで組む形。同梱の既定は `sections`
- **注記**: 起こすときに1回読み、`report` の部品の合併・欄の説明・道具の説明・記法の指示・検査を決める。開いているセッションは
  起こしたときの組み方のまま変わらない。描く側は設定を読まず、記録の部品（`Section` か `Slide`）で描き分ける。決定は ADR 0159
- **避ける言い方**: モード（仕事／雑談の切り替えと紛れる）、単位（部品の定義の「本文の1単位」と紛れる）

### 部品

- **英語識別子**: `LeafComponent`（`src/shared/report/report-block.ts`）/ `kind`（`text` / `list` /
  `table` / `matrix` / `compare`（`relation` で対等と前後を選ぶ）/ `note` / `stats` / `code` / `mermaid` / `graph`（`source` の1行1エッジの記法で受ける flowchart。行頭の `+ ` / `- ` / `~ ` が足した・消した・変えたの印。ノードだけの行は `名前 | 説明` で説明の1行を足せ、分岐・合流・囲み・点線の無い5ノード以下の一本道はカードの連鎖で、主経路が6ノード以上の図は段の帯と結合子で描く）/ `chart` / `timeline`（時刻の軸に行ごとの帯・延びた分・出来事を並べる図。延び・出来事・一点の無い区間の長さの比べは `chart` の `span`）/ `svg`（座標つきの図形で書く図）/ `plot`（図の申告。`question`〔読者がその図で決めること。全角60字以内の1文〕・`data`〔列の並び。各列は `name`・`type`〔`N` 名義 / `O` 順序 / `T` 時間 / `Q` 量〕・`values`〕・`relation`〔`compare`・`rank`・`part`・`trend`・`change`・`distribution`・`correlate`・`range` の8語〕と任意の `form`〔形の上書き〕を受け、色・座標は書かせない。形は下の「図の決定表」が決め、形ごとの描き方が入るまでは `data` を表として描く）/ `options` / `optionCompare`（下の「選択肢の比較」）/ `decisions`（下の「決定の一覧」）/ `shots`（下の「確認済みの場面」）/ `samples`（下の「計測値の分布」）/ `causeChain`（下の「原因の連鎖」）/ `haltPoint`（下の「停止の状況」）/ `taskGraph`（下の「タスクの依存図」）/ `reviewFindings`（下の「レビューの指摘」）/ `claims`（確度つきの主張）/ `image`（画面の画像）/ `markdown`）/ `fold`（畳むときの見出し）/ `aside`（部品の欄外注。下の「欄外注の列」）/
  欄の `from` / `to`（表のセルの前後）・`tag`（表のセルの列挙型のバッジ。色は `tone` が表の `legend` にあるときだけ付き、無ければ1色）・`tone`（`tag` のセルの色の字。`a`〜`e`。`graph` の ` @a`〜` @e` と同じ系列色で、状態は言わない）・`legend`（表の色の凡例。`tone` と語の並びで、`graph` の `legend` と同じ形。表で使った色だけを題の下に描く。凡例に無い `tone` は差し戻し）・`emphasis`（表の行の強調。`{ cells, emphasis: true }`で3行まで。超えれば差し戻し）・`detail`（表の行の詳しい中身。`{ cells, detail }` で書き、行を押して開いて読む）・`depth`（表の行の字下げの段。`{ cells, depth }` で 1〜3 を書き、子を親の直下に1段深く置く）・`best`（表の行の最良のセルの列。`{ cells, best }` で 0 始まりの位置を書き、◆の印が付く。範囲外は差し戻し）・`before`（`stats` の前の値）・`total`（`stats` の全体の数）・`change`（`stats` の前との差の字）・`keyFigures`（`report` の欄。結論の直下に並べる 3〜4 個の数のカードで、項目の形は `stats` の `items` と同じ。部品の欄ではない）・`label`（`list` の項目の名前）・
  `flow`（`list` の `style` の一本道の流れ）・`cards`（`list` の `style` の並列の区画。2〜4項目を横に並べる）・`sides`（`compare` の2つの側。`heading` と、`kind` で選ぶ中身。`kind` を省いた側は `points`。`kind` が `image`〔`path`と任意の `region`（変わった場所の枠。% の `left`・`top`・`width`・`height`）〕/ `code`〔`language`・`source`〕/ `points` / `mermaid`〔`source`〕/ `graph`〔`direction`・`source`・`legend`〕/ `svg`〔`width`・`height`・`shapes`〕の合併型）・
  `width` / `height`（`svg` の viewBox の大きさ）・`shapes`（`svg` の図形の並び。`kind` が `rect`〔`x`・`y`・`width`・`height`・`label`・`emphasis`〕/ `line`〔`x1`・`y1`・`x2`・`y2`・`arrow`・`label`〕/ `text`〔`x`・`y`・`text`〕の合併型）・`emphasis`（`rect` の枠を強調する真偽値）・`arrow`（`line` の終点に矢じりを付ける真偽値）・
  `verdict`（`options` の候補の判定）・`claim` / `certainty` / `basis` / `howToVerify` / `question` / `source`（`claims` の項目。下の「確度つきの主張」）・`descriptionList`（名前と値の対の並びの `kind`）の項目の `term`（名前）/ `description`（値。質問の選択肢の `description` とは別）・
  `trace`（作業でした手の並びの `kind`）の行の `title`（した手の1行）/ `status`（`ok` 通過 / `ng` 失敗 / `notStarted` 未着手）/ `supplement`（題の下に添える所要・差分の行数・場所）/ `output`（開いて見るコマンドの出力やコードの字）・
  `path`（`image` の画像のファイル）・`caption`（`image` の何が見えるかの1行）・`notes`（`image` の番号つきの説明の並び）・
  `chartKind`（`chart` の種類。`bar` / `line` / `pie` / `arrow` / `slope` / `span` / `share` / `funnel`〔段階ごとに残った数と、前の段からの率〕）・`labels`（`chart` の横軸・扇形・項目・部分の名前）・
  `series`（`chart` の系列。`name` と `values`）・`horizontal`（`chart` の `bar` を横棒にする真偽値）・`emphasis`（`chart` で差し色にする項目の名前の並び。`labels` の部分集合で、`line` は系列名も書ける。`svg` の `rect` の `emphasis` とは別。`timeline` では差し色にする行の `name` の並びで、`tone` を書いた行には効かない）・`estimated`（`chart` の `bar`・`line` で、計測していない見込みの値の項目の名前の並び。`labels` の部分集合）・
  `rows`（`timeline` の行の並び。`name`・`start`・`end`〔省くと一点〕・`extra`・`uncertain`・`after`・`lane`・`tone`）・
  `tone`（`timeline` の行の状態の語。`ok`・`warn`・`ng` で、省くと `none`。凡例の語は「正常」「注意」「異常」）・`start` / `end`（`timeline` の行の開始と終了。`HH:MM`・ISO の日時・分の数のどれかで、1つの部品の中で混ぜない）・
  `extra`（`timeline` の行の `end` より後へ延びた区切りの時刻の昇順の並び）・`uncertain`（`timeline` の行の終わり〔`extra` があればその最後〕より後ろに続く、止まりうる区間。終わりの時刻 `until` と一言 `label`）・`after`（`timeline` の行が待つ行の `name` の並び。待たれる行の終わりからこの行の開始へ矢印で描く）・`until`（`uncertain` の区間の終わりの時刻）・`lane`（`timeline` の行の役ごとのまとまり）・`events`（`timeline` の出来事の印の並び。`at` と `label`）・`at`（出来事の時刻）/
  `LeafComponentField`（使われ方の記録で数える欄の名前）
- **定義**: **セクションの中に並ぶ、種類の決まった本文の1単位**。中身を持つものを内容部品、並びや枠を決めるもの（`Row`・`Grid`・`Card`・`Section`・`Slide`）を配置部品と呼び分け、この項は内容部品（`LeafComponent`）を指す。種類ごとに決まった形の React の部品で
  直接描く（ADR 0042）。質問の添え書きの図も同じ部品で描く（ADR 0117）。部品の文字は行頭の部品の記法と `<` を逃がし、インラインの記法
  （inline code・太字・リンク）だけが効く。`fold` のある部品は `<details>` に畳む
- **注記**: **`markdown` の部品が逃げ道**で、中身は逃がさず今の本文と同じ経路で描き、行を落とす整形
  （`tidyReportOutline`）もこの部品に掛かる。どの部品にも当てはまらないときだけ使い、逃げ道の外側に部品の
  種類がある記法（見出し・表・箇条書き・`note`・`stats`・フェンス）を書いた `report` は
  差し戻す。崩れた部品・知らない種類の部品は入口で落とす。種類ごとの使いどころは各部品の `describe` が持つ。
  **`options` は候補の比較**（候補ごとの判定〔採る / 検討 / 採らない〕と理由を1案1行に積む。書き手の順のまま描く）、
  **触ったファイルの一覧は書き手の部品ではない**（tsukumo が git の差分から出し、最終レポートの頭の「変えたファイル」の畳みに置く。旧い記録に残る `files` の部品は読み戻しでだけ描く）。
  **欄**は事実か判定を言うものだけで（前後の値・名前・流れ・判定）、描き方は tsukumo がその意味から決める。
  段階ごとに文が要る一本道は `list` の `flow`、一本道でも段階の名前が短ければ・分岐・合流があれば `graph`（`source` の1行1エッジの記法〔`A -> B: 語`。ノードだけの行は `名前 | 説明`〕で渡し、ID とラベルの引用符は tsukumo が組む。`sequenceDiagram`・`stateDiagram-v2` の 2 種だけが `mermaid`）
- **避ける言い方**: 塊（以前の呼び名）、ブロック（Markdown の block と紛れる）、要素（HTML の要素と紛れる）、`options` を
  「選択肢の比較」や「決定の一覧」と呼ぶこと（`OptionCompare`・`Decisions` の部品の名前と紛れる。`options` は「候補の比較」）

### 形の名前

- **英語識別子**: 列挙 `REPORT_SHAPE_TAGS`（`src/server/report/core/usage/report-usage-record.ts`。過去の行を読む）/
  使われ方の記録のセクションの欄 `shapeTag`（形の名前を省いたセクションは `unspecified`）。
  値は 因果 `cause`・つながり `connection`・位置 `position`・状態 `state`・時間 `time`・順序 `order`・量 `quantity`・
  選択 `choice`・属性の並び `attribute`・対応 `mapping`・見比べ `comparison`・境界 `boundary`・並列 `parallel`・一言 `single`
- **定義**: **セクションが表す内容の形。** 書き手がセクションごとに1つ言い、形の名前ごとに第一候補・許す代替・許さない部品が決まる。
  許さないのは下の段（`table`・`list`・`text`）だけ
- **注記**: 旧い `sections` のセクションの欄の仕組みで、`components` の `Section` は形の名前を持たない（ADR 0038）。前後・確度・所在は形の名前にせず、どの形にも掛かる添え物として扱う（確度は `claims` の部品が受ける）。`svg` の部品の欄 `shapes` と紛れるので、
  識別子に `shape` を単独で使わない
- **避ける言い方**: 形の札（以前の呼び名）、タグ、型（`task` の `genre`〔報告の種類〕と紛れる）

### 図の決定表

- **英語識別子**: `figureDecision`（`src/shared/report/figure-decision.ts`）/ 行の並び `FIGURE_DECISION_ROWS` /
  形 `FigureForm`（列挙 `FIGURE_FORMS`。`src/shared/report/figure-grammar.ts` の `plot` の欄 `form` と共有）/ 必須の注記 `FigureNote`（列挙 `FIGURE_NOTES`）/ 基数の境 `CARDINALITY_BOUNDS` /
  置いてはならない形の規則 `FIGURE_HARD_RULES`・`forbiddenFormOf` / 書き手の上書きの解決 `plotFormOf`
- **定義**: **`plot` の申告（列の型・基数・関係）と利用者の図の既定から、形と必須の注記を決める順序つきの行の並び。**
  上から当てて最初に当たった行を採り、当たらなければ表にする
- **注記**: 必須の注記は種類だけを返し、差や割合の値は組まない。置いてはならない形（Draco の hard 制約に当たるもの）は
  体裁の好みを含めない。基数の境は目安で、実証された閾値ではない
- **避ける言い方**: 推薦表、ルール表（差し戻しの条と紛れる）

### 確度つきの主張

- **英語識別子**: 部品の `kind` の `claims`（`src/shared/report/report-block-prose.ts` の `claimsBlockSchema`）/ 項目の欄 `claim`（主張）・
  `certainty`（確度。確定 `confirmed`・推測 `inferred`・未確認 `unverified`）・`basis`（根拠）・`howToVerify`（確かめ方）・
  `question`（問い。省ける）・`source`（出どころ。省ける）
- **定義**: **主張ごとに確度・根拠・確かめ方を1組で持つ部品。** 確かめていないこと・推測を書く配置先で、確定でない項目は確かめ方を空にできない
- **注記**: 検証の結果（テスト・型検査）は `checks` に書き、この部品に入れない。`note` の `ask` は答えの出ていない問い1つに使う。
  問いを持つ確定の項目は出どころが必須で、入力の検査で落とす。全部の項目が問いを持つときだけ主役の欄に配置でき、導出は `research`。
  `basis` は根拠の文、`source` は出どころ（`path:line`・URL・出典の印）。
  決定は `docs/architecture/display.md` の「出力の分離（セリフと詳細）」（`display/block-field.md`）と ADR 0112 論点 3・6
- **避ける言い方**: `claim` を単独で概念の名前にすること（セッションの占有 `SessionClaim` と紛れる）、確信度

### 選択肢の比較

- **英語識別子**: `OptionCompare`（部品名）/ `optionCompare`（`kind`。`src/shared/report/report-block-comparison.ts` の `optionCompareBlockSchema`）/
  欄 `options`（案の並び。`name`・`summary`・`picture`・`verdict`。`verdict` の値は `recommend` 推奨・`adopt` 採用・`reject` 不採用。画面の札の語は順に「おすすめ」「✓ 採用」「不採用」）・
  `criteria`（観点の行の並び。`name`・`values`）
- **定義**: **案を列、観点を行に揃え、推奨か採否の印を付ける部品。** 主役の欄にもセクションにも配置できる
- **注記**: 観点ごとの値の数は案の数と同じ。推奨は1案まで。採用か不採用の印を1つでも使うなら全部の案に採用か不採用を付け、推奨と混ぜない
  （3つとも入力の検査で落とす）。決定は ADR 0112 論点 6
- **避ける言い方**: 候補の比較（`options` の呼び名）、比較表

### 決定の一覧

- **英語識別子**: `Decisions`（部品名）/ `decisions`（`kind`。`src/shared/report/report-block-comparison.ts` の `decisionsBlockSchema`）/
  欄 `items`（論点の並び。`topic` 論点・`adopted` 採った案〔`mark` 案の記号・`name` 案の短い名前〕・`reason` 理由・`by` 決定者・
  `rejected` 退けた案〔`mark` 案の記号・`name` 案の短い名前・`reason` 退けた理由の並び〕）。`mark` は「1b」などで、採った案と退けた案の項目が持つ。
  `by` の値は `user`（利用者が決めた。印は「利用者」）・`delegated`（利用者に任されて書き手が決めた。印は「委任」）・`writer`（書き手が聞かずに決めた。印は「書き手」）。
  旧い欄 `decision`（採った案を 1 つの文で書いた）は、過去の記録の受け口 `decisionsOfLegacyComponent` だけが読む
- **定義**: **論点ごとに採った案・理由・退けた案・決定者を 1 行に揃え、論点の数だけ縦に積む表の部品。** 主役の欄にもセクションにも配置できる
- **注記**: 論点・採った案の名前・決定者は必須で、欠けた形と空の文字列は入力の検査で落とす。案の記号は省け、名前に含めない。
  理由は省け、省いた項目のうち、退けた案があり決定者が `user` でない項目は「理由の記録なし」と描く。
  退けた案は省けるが、書くなら案の名前と理由は必須。題は表の通し番号の「表n」で表の上に付く。
  1 つの論点の候補と理由だけなら `options`、案を観点で比べるなら `optionCompare`。決定は ADR 0112 論点 6・ADR 0133・ADR 0143
- **避ける言い方**: 決定表（図の決定表 `figureDecision` と紛れる）、決定ログ、不採用の案（`rejected` の呼び名。`optionCompare` の印「不採用」と紛れる）

### 確認済みの場面

- **英語識別子**: `Shots`（部品名）/ `shots`（`kind`。`src/shared/report/report-block-diagram.ts` の `shotsBlockSchema`）/
  欄 `items`（場面の並び。`path` 画像のパス・`label` 場面の名前・`width` 撮った幅〔px の数〕・`status` 結果）。
  `status` の値は表の状態のセルと同じ `ok`（済み）・`warn`（注意）・`ng`（不可）
- **定義**: **撮って確かめた場面を 2〜8 件、縮小の画像に場面の名前・撮った幅・結果の印を添えて書いた順に並べる部品。** 主役の欄にもセクションにも配置できる
- **注記**: 場面が 1 件の形と、幅か結果の欠けた形は入力の検査で落とす。場面が 1 つなら `image`（`Picture`）。
  前後の対がある変更は前後の対を主役の欄に、確認済みの場面を最初のセクションに置く。決定は ADR 0112 論点 2・6
- **避ける言い方**: スクリーンショット一覧、撮影結果（`checks` の検証の結果と紛れる）

### 計測値の分布

- **英語識別子**: `Samples`（部品名）/ `samples`（`kind`。`src/shared/report/report-block-diagram.ts` の `samplesBlockSchema`）/
  欄 `values`（1 回ごとの計測値を測った順に並べたもの）・`unit`（単位）・`label`（軸の名前）・
  `axis`（点の並べ方。`value` 値の軸〔既定〕・`order` 測った順の軸）・`target`（目標の線の 2 本までの並び。`value` 値・`label` 線の名前）・
  `better`（目標の線の 1 本目に対してよい向き。`up`・`down`。省くと外れを塗らない）
- **定義**: **同じ対象を繰り返し測った値を 3〜60 件点で並べ、中央値と目標の線（2 本まで）を重ねる部品。** 既定は 1 本の値の軸に点を積み、
  測った順の軸では横に測った回・縦に値を取って何回目が外れたかを見せる。主役の欄にもセクションにも配置できる
- **注記**: 軸の範囲・刻みと中央値は描く側が計算し、書き手は渡さない。目標の線の名前には値と単位を書かず、描く側が添える（書いても重ねない）。
  記録済みの 1 本の object の `target` は 1 本の並びとして読む。
  21 件以上の分布の形は `plot`、項目ごとの大きさと前後は `chart`。決定は ADR 0112 論点 6
- **避ける言い方**: ヒストグラム（`plot` が 21 件以上の分布で選ぶ形と紛れる）、数直線（`plot` が 2〜6 行で選ぶ形と紛れる）

### 原因の連鎖

- **英語識別子**: `CauseChain`（部品名）/ `causeChain`（`kind`。`src/shared/report/report-block-prose.ts` の `causeChainBlockSchema`）/
  欄 `symptom`（症状。`text`・`evidence`）・`links`（連鎖の段階。`text`・`evidence` 根拠・`certainty` 確度・`howToVerify` 確かめ方。最後の段階が根本の原因）・
  `fix`（対処。`text`・`evidence`・`state`〔`done` 実施済み・`proposed` 提案〕）・`ruledOut`（除外した仮説。`hypothesis`・`reason` の並び）
- **定義**: **症状から根本の原因までの「なぜ」を 1〜6 段階の連鎖にし、段階ごとに根拠と確度を添えて縦の線に並べる部品。** 主役の欄にもセクションにも配置できる
- **注記**: 確度の語彙と、確定でない段階は確かめ方が必須という条件は `claims` と同じで、入力の検査で落とす。対処と除外した仮説は省ける。
  試した手の順と成否は `trace`、名前のつながりは `graph`、連鎖に入らない未確認の点は `claims`。決定は ADR 0112 論点 5・6
- **避ける言い方**: なぜなぜ分析（手法の名前と紛れる）、原因の流れ（主の図の表の「原因の流れ」は `graph` も含む）

### 停止の状況

- **英語識別子**: `HaltPoint`（部品名）/ `haltPoint`（`kind`。`src/shared/report/report-block-prose.ts` の `haltPointBlockSchema`）/
  欄 `stoppedAt`（停止位置）・`cause`（原因）・`evidence`（原因の根拠）・`kept`（残したものの並び）・`reverted`（戻したものの並び）・`needs`（再開の条件）・
  `steps`（段階の並び。項目は `name` 段階の名前・`state` の `done` 済み・`stopped` 停止・`todo` 未着手）
- **定義**: **途中で止めた作業の停止位置・原因と根拠・残したものと戻したもの・再開の条件を、決まった順に名前と値の対で並べる部品。** 主役の欄にもセクションにも配置できる
- **注記**: 6 欄は全部が必須で、残したもの・戻したものが無ければ空の並びを渡す。
  `steps` は省け、書くなら 2〜8 段階・停止がちょうど 1 つ・前は済み・後は未着手にする（停止位置の行の前に段階の帯を描く）。題を持たず、図の通し番号に入らない。
  主役の欄に置くと報告のパターンは終わり方によらず `halt`。利用者に頼むことは今までどおり「お願い」（`favor`）にも書く。
  試した手の順と成否は `trace`、狙いと今の対は `compare`。決定は ADR 0112 論点 5・6
- **避ける言い方**: 中断の部品（報告のパターンの「中断」〔`halt`〕と紛れる）、ブロッカー

### 手順

- **英語識別子**: `Procedure`（部品名）/ `procedure`（`kind`。`src/shared/report/report-block-prose.ts` の `procedureBlockSchema`）/
  欄 `steps`（手順の並び。`title` 題・`when` 条件・`irreversible` 戻せない・`detail` 説明・`command` コマンド・`expected` 成功時・`failures` 失敗時の対処・`duration` 所要・`result` 結果）。
  対処は `symptom` 症状・`remedy` 対処・`command` コマンド・`backTo` 戻り先の手順の題。報告のパターンの値は `procedure`
- **定義**: **読み手が実行する手順を、番号・コマンド・成功時の見え方・失敗時の対処の順に縦へ並べる部品。** 主役の欄にもセクションにも配置できる
- **注記**: 手順は 2〜12 件、対処は 1 手順に 3 件まで。番号は描く側が振る。題を持たず、図の通し番号に入らない。
  作業で実行し終えた手の順と成否は `trace`、停止位置と再開の条件は `haltPoint`。決定は ADR 0189
- **避ける言い方**: 手順書、ステップ（作業の表示のプログレスバーのフェーズと紛れる）

### タスクの依存図

- **英語識別子**: `TaskGraph`（部品名）/ `taskGraph`（`kind`。`src/shared/report/report-block-diagram.ts` の `taskGraphBlockSchema`）/
  欄 `tasks`（タスク ID の並び）・`edges`（依存の対 `[前, 後]` の並び。前が済むと後に着手できる）
- **定義**: **登録したタスクの依存と着手できるものを、依存の深さの順に並べたカードと矢印で描く部品。** 浅い図は深さの列を左から並べ、深い図と列を越える依存はカードを縦に積んで左の帯に矢印を通す。書き手は ID と依存の対だけを渡し、題・難しさ・ループ可・状態はタスクの保存先から描く側が引く。主役の欄にもセクションにも配置できる
- **注記**: ID は 2〜12 件。重複した ID・並びに無い ID を指す対・自分自身への対・循環する依存は入力の検査で落とす。
  一覧に無い ID と、保存先が読めないときは ID と依存の対だけを描く。題を持って図の通し番号に入り、主役の欄に置くと報告のパターンは `tasks`。
  名前のつながりは `graph`、属性を列で並べるなら `table`。決定は ADR 0112 論点 6・10
- **避ける言い方**: タスクのグラフ（`graph` の部品と紛れる）、依存グラフ

### レビューの指摘

- **英語識別子**: `ReviewFindings`（部品名）/ `reviewFindings`（`kind`。`src/shared/report/report-block-prose.ts` の `reviewFindingsBlockSchema`）/
  欄 `items`（指摘の並び。`severity` 重さ・`title` 題・`location` 場所・`detail` 内容・`reproduction` 再現・`state` 扱い）・`dismissed`（見送りの並び。`title`・`reason`）。
  `severity` の値は `major`（重大）・`minor`（軽微）、`state` の値は `open`（未対応）・`fixed`（直した）。報告のパターンの値は `review`
- **定義**: **コードレビューの指摘を重さの順の群に分け、1 件 1 枚のカード（重さ・題・扱い・場所・内容・再現）に描き、末尾に見送りを 1 行ずつ添える部品。** 頭に重さごとの件数のバッジと割合のバーを置く。主役の欄にもセクションにも配置できる
- **注記**: 指摘は 1〜12 件で、件数は描く側が数え、書き手は書かない。場所は `path:line` か `path` で、git 管理下のパスなら押せる。
  再現は `reproduction` に書き、`checks` に入れない。マージの可否は結論の 1 文に書く。採って直した指摘は `fixed`、採らないものは `dismissed` に理由と書き、`decisions` で書かない。
  題を持って図の通し番号に入り、主役の欄に置くと報告のパターンは `review`。
  この部品の「見送り」は、トークン消費の見直しの「見送り」（`docs/glossary/usage-review.md`）とは別の語。決定は ADR 0136
- **避ける言い方**: レビュー結果（`/code-review` の出力そのものと紛れる）、指摘一覧

### 欄外注の列

- **英語識別子**: `gutter`（記法の印は `with-gutter`〔部品と欄外注の外枠〕/ `gutter`〔欄外注の並び〕/ `gutter-note`〔欄外注1つ〕、
  CSS は `report-gutter` ほか）/ 部品の欄 `aside`（**部品の欄外注**。どこを見る・部品全体への注の1行）
- **定義**: **レポートの本文の列（63em）の右に置く、欄外注の列**。出すのは `memo` の `note` と部品の `aside` だけで、
  直前の部品の上端に揃える。本文の列の右に 160px 以上空かないときは、部品の直後の1行として本文の中に畳む
- **注記**: 部品の欄の `aside` は「補足メッセージ」の `aside` とは別物。単独の「柱」は中くらいのビューポート幅でサイドバーを畳んだ
  柱（`rail`）を指すので、本文の右の余白の列は「欄外注の列」と書く
- **避ける言い方**: 余白の柱・傍注の柱（以前の呼び名）、単独の柱（`rail` と紛れる）、サイドノート、脇（補足メッセージと紛れる）

### 出典の番号札

- **英語識別子**: `cite`（行内の印 `{{cite: id …}}` の種類）/ `sources`（`Report` の欄。出典の `id`・`title`・`url` の並び。
  形は `reportSourceSchema`）/ `citedSourceIds`（置ける欄の初出の順の id）/ `CitationTable`（id → 番号・題・ホスト名）/
  `CitationList`（本文の末尾の「出典」の一覧）
- **定義**: **本文の主張の直後に置く、外の出典を指す番号のバッジ**。番号は描く側が初出の順に 1 から振り、触れるか焦点で
  題と URL のカードが出る。番号を押すと本文の末尾の「出典」の一覧の行へ飛び、カードを押すと出典を新しいタブで開く
- **注記**: 置けるのは `text` の部品・`table` のセルと行の詳細・`list` の項目・`claims` の claim・basis・source・`causeChain` の症状・段階・対処の `text` と `evidence`・`procedure` の手順の `detail` と対処の `remedy` だけ（ADR 0078）
- **避ける言い方**: 脚注（Markdown の `[^1]` の脚注と紛れる）

### 用語の注

- **英語識別子**: `terms`（`Report` の欄。用語の `term`・`note` の並び。形は `reportTermSchema`）/ `firstTermPlaces`（語ごとの
  初出の部品の id と欄の字）/ `TermNoteTable`（語 → 注と初出の場所）/ `rehypeTermNote`（初出の1か所に点線と札を描く処理）
- **定義**: **本文の用語の初出の1か所に付く点線と、触れるか焦点で出る「用語」と1文の注の札**。注はレポートごとに閉じ、
  前のレポートから引き継がない
- **注記**: 照らすのは出典の番号札を置ける欄と同じ欄で、字の完全一致。inline code・リンク・行内の印の中は照らさない（ADR 0078）
- **避ける言い方**: 脚注（Markdown の `[^1]` の脚注と紛れる）

### やり取りの列

- **英語識別子**: `ReportOutline`（部品。`src/browser/components/page/conversation/components/report-outline/report-outline.tsx`）/
  `ReportOutlineEntry`（見出し1つ。`level` は `section`〔`##`〕/ `sub`〔`###`〕）/
  `OutlineReport`（レポートの行の材料。`src/browser/components/page/conversation/domain/outline-report-row.ts`）
- **定義**: **メインビューの左の列**。記録ウィンドウの中のやり取りの一覧と、読んでいるやり取りのレポートの行・見出しの
  並び（レポート → `##` → `###` の3段）を、本文を押しのける列として置く。押すとそのやり取り・レポートの頭・見出しへスクロールする。名前は「やり取り」
  （以前は「目次」）。頭は「やり取り｜セッション」の切り替えで、セッション側にはこの作業ツリーの「ピン留め」の群と今日・昨日のセッションを出す
- **注記**: セッション側の先頭の「ピン留め」の群には、利用者が挿したセッションを日付によらず並べ、行の右端の ↩ から詳細を経ずに1手でそのセッションへ戻れる。
  ピンでない行はホバー・フォーカスの間だけ時刻の位置に挿す口が出る。行の本体を押すと詳細を開くだけで、詳細の頭でも挿す・外すができる
- **注記**: 見出しは描いた本文の DOM（`h3` / `h4`）から拾い、畳んだ `<details>` の中のものは数えない。
  列は隠さず常に出し、畳むと頭の行だけの帯（見出しの帯）になる。出し方の規則は `docs/architecture/display.md` 4.2、
  寸法・畳みの幅は `docs/architecture/screen-design/layout.md` 13.4「やり取りの列」
- **注記**: 狭い画面（760px 以下）では、やり取りの並びは引き出しの「やり取り」のタブに移る
- **避ける言い方**: 目次（見出しだけの並びだった頃の名前）、アウトライン、TOC

### 質問の選択肢の比較

- **英語識別子**: `QuestionOption.preview`（`src/shared/session-driver/question.ts`。カードは `<Inquiry>`）
- **定義**: 質問（`AskUserQuestion`）の**選択肢ごとに付く Markdown の本文**と、それをメインビューに
  並べたサーフェス。表・図・メリットとデメリットで案を見比べるためのもので、答え待ちの間だけ出る
- **注記**: **選択肢そのものは入力欄の箱に出たまま**（押す場所と読む場所を分ける。
  `docs/architecture/display.md` 4.2）。箱で触れた選択肢のカードが比較の面で光る
- **注記**: `preview` は `AskUserQuestion` が元から持つ項目名なので**そのまま使う**。描くのは
  レポートと同じ経路（同じ記法・同じサニタイズ）
- **避ける言い方**: プレビュー（カタカナだけだと「下書きの見え方」と読める）、選択肢の詳細
  （`description` と紛れる）、選択肢の比較（レポートの部品の名前）

### 穴

- **英語識別子**: なし（`tw new --draft` のドラフトの課題として Beads に残す）
- **定義**: **Claude の HTML と tsukumo の `report` を同じ題材で見比べて見つかった、tsukumo で表現できない・粗くなるもの。**
  1件につきドラフトの課題を1件登録し、梯子のどの段かを本文に書く
- **注記**: 本文の型・記録の保存先・採らない穴は `docs/architecture/display/block-criteria.md`「見比べで見つかった穴」
- **避ける言い方**: ギャップ、不具合（部品の描画の不具合と紛れる）

### 梯子

- **英語識別子**: なし
- **定義**: **穴を置く5段の並び。** 1 今の部品・記法で書ける／2 規約か道案内で足りる／3 欄を足す／4 部品を足す／5 採らない。
  上から順に問い、最初に当たった段が穴の扱いになる
- **注記**: 置き換え済みの ADR 0028 の梯子（部品を上から試す段。ADR 0038 が申告と決定表に替えた）とは別のもの。こちらは穴の扱いの段
- **避ける言い方**: レベル、ランク
