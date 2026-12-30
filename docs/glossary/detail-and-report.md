# 用語集: 詳細とレポート

ステータス: **正典**。入口は `docs/glossary.md`（用語集の方針と、子のファイルの一覧）。

責務: 詳細（ターンの本文）とレポートの結論部の用語（本文の欄・最終レポート・タスク見出し行・報告の種類・報告のパターン・主役の欄・主役の部品・変更のラベル・中間レポート・草稿・骨組み・経過の畳み・お願い・したこと・やっていないこと・計測条件・検証結果・合図の行）を持つ。
読む時: レポートとその結論部・中間レポートを指す語の表記に迷ったとき。
直す時: この範囲の用語を足す・識別子を変えるとき（用語はこの子に足し、親には足さない）。

## 表示

### 詳細

- **英語識別子**: `detail`
- **定義**: **ターンの本文**そのもの（手順・コード・表・判断とその理由）。メインビューに
  レポートとして出す
- **注記**: **中身は変えない。** 読みづらさの主因は見た目なので、整形は見た目の範囲に留める
  （`docs/requirements.md` 2.2）。**文体は中立の技術文**で、キャラクターの口調はセリフが担う
  （`docs/architecture/display.md` 4.2）
- **注記**: 表示単位としては「レポート」と呼ぶ。「詳細」はセリフと対になる役割の名前
- **注記**: レポート本文と質問の選択肢の `preview` の入れ物の CSS の class 名は `detailBlockClassName`
  （Markdown の部品が公開する。外の部品は CSS を import せずこの名前を自分の要素に重ねて付ける）
- **避ける言い方**: ログ、詳細情報

### 本文の欄

- **英語識別子**: `MainViewReportBody`（メインビューの本文。`regions` か `markdown`）/ `MainViewReportRegions`（`report` ツールの本文の欄の並び）/
  `MainViewReportSection`（セクションの欄。`id`・`heading`）/ `MainViewA2uiReport`（面の値。頭・図・セクション・振り返り・お願い）/
  `reportDrawsAnything`（本文に描くものがあるか）
- **定義**: **メインビューの本文を、Markdown 1本に畳まずに分けて持つ単位**。`report` ツールの本文は、セクションの欄（`id` と見出しの字）と、
  頭（結論・合図の行）・図・セクション・振り返り・お願いを持つ面の値を持つ。最終のときの頭は、頭にフェーズごとの所要時間を足したもの。セクションの欄の `id` は、整形して
  図を先頭に足したあとのセクションの並びの位置。`report` ツール以外の本文（詳細・フェーズのまとめ）は Markdown 1本の欄にする
- **注記**: 描く側は欄の Markdown を読まず、面の値（`MainViewReportRegions.a2ui`。頭・お願い・セクション）から描く。描くものがあるかは `reportDrawsAnything`（`src/browser/domain/main-view/main-view-report-body.ts`）が数える。
  形の決めは `docs/architecture/adr/0031-report-body-as-regions.md`
- **避ける言い方**: ブロック、部品（セクションの中の `LeafComponent` と紛れる）、パート

### 最終レポート

- **英語識別子**: `final`（`MainViewStep.mark` の値）
- **定義**: **そのやり取りで最後の、中間でない本文**。`report` ツールが呼ばれたターンでは
  最後の呼び出し、呼ばれなかったターンでは最後の本文（`browser/domain/main-view/main-view.ts` の `markFinalReport` /
  `selectLastText`）。画面に「最終レポート」の語は出さない。**いちばん新しいやり取りでは、
  そのやり取りが閉じている（ターンが `running` でなく、バックグラウンドタスクも残っていない）ときだけ
  `final` が立つ**（閉じていないあいだは、次の `report` でいま最後の本文が
  中間レポートへ回るかもしれないため）
- **注記**: **以前は「締めの本文」と呼んでいた。** `report` が呼ばれなかったターンの受け皿
  だけに残る過去の呼び名で、いまは判定を持たない（本文の中身が実況かどうかも問わない）。
  それまで積んでいた実況・英訳・資料の判定と、その経緯は `docs/history/decision.md` が正典
- **避ける言い方**: 結論、まとめ、サマリー（`report` ツールの `conclusion` 引数と紛れる）

### タスク見出し行

- **英語識別子**: `ReportHead`（`report-head.tsx`。タスクID・名前・終わり方のバッジの行は `report-title-row`、ラベルと終えたフェーズの行は `report-meta`）。載せるタスクは `ReportTask`
  （`report` の `task`。終わり方は `outcome`）
- **定義**: **レポートの結論部のいちばん上の行**。1行目はタスクID・作業の名前（見出し）・
  終わり方のバッジ（✓ 完了〔`finished`〕 / ？ 答え待ち。`stopped` は描かない）と、書きかけなら「書きかけのレポート」、
  2行目はラベル（「中間レポート」）・終えたフェーズのうち、あるものだけを並べる（中黒ではつながない）（`docs/architecture/display/conclusion.md`
  「タスクの作業のレポートは、結論部を「タスク見出し行・見出し・一文」の3段にする」）
- **避ける言い方**: パンくず、メタ情報（パンくずはタスクのモーダルの「戻る」の呼び名）

### 報告の種類

- **英語識別子**: `genre`（`report` の `task` の欄）。型は `ReportGenre`、値は `work`（作業）・`decision`（判断）・
  `research`（調べもの）。無い・読めないときは `unspecified`
- **定義**: **終わった仕事の報告の型**。種類ごとに既定のセクションの並びを選ぶ（並びの正典は `REPORT_FIELD_CARD_NOTES` の `task`）。
  省略できる。止めた報告（`outcome` の `stopped`）は種類によらず中断の型で、この欄とは別
- **避ける言い方**: 報告の kind、type（`kind` は `ReportTask` の判別子）

### 報告のパターン

- **英語識別子**: `ReportPattern`（型）、`REPORT_PATTERNS`（値の一覧）、`reportPatternOf`（導出の関数）、`pattern`（使用記録の欄）。
  値は `change`（変更）・`diagnosis`（診断）・`proposal`（提案）・`research`（調査）・`measurement`（計測）・
  `decision`（決定の記録）・`tasks`（タスクの登録）・`halt`（中断）・`review`（レビュー）・`procedure`（手順）・`answer`（短い答え）の 11 種と、`structure`（構成の説明）・`timeline`（時間の内訳）・`none`（主役なし）
- **定義**: **読み手が読了後に取る行動で分けた報告の型**。書き手は書かず、主役の欄に置かれた部品の種類・終わり方・図を置かない理由から
  tsukumo が導出して、使用記録にだけ記録する。選択肢の比較だけは、採用か不採用の印を持つ案があるかも導出の材料にする。
  描画と差し戻しはこの値で分岐しない（導出の表は `docs/architecture/adr/0112-report-lead-part-and-derived-pattern.md` 論点 4）
- **避ける言い方**: 報告の種類（書き手が `task.genre` に申告する別の値）、テンプレート、雛形（レポート全体の形は切り替えない）

### 主役の欄

- **英語識別子**: `figure`（`Report` の欄。部品の ID を 1 つ。置かない理由は隣の `figureNone`）
- **定義**: **結論部の直後、セクションの前に 1 つだけ描く部品の欄**。読み手の問いに直接答える部品を置く。同じ部品をセクションには置かない
- **注記**: 本文の組み方が `slides` のセッションでは `Report.figure` を使わず、1枚目の `Slide` の `visual` が主役の欄に当たる（ADR 0159 論点3）
- **避ける言い方**: 主の図の欄、図の欄（図の部品だけを受けていたころの呼び名。ADR 0060）、リード

### 主役の部品

- **英語識別子**: `FIGURE_COMPONENTS`（`Report.figure` に置ける内容部品名の一覧。`src/shared/report/a2ui-report-catalog.ts`）/
  `PLACED_FIGURE_KINDS`（主役の欄に配置できる部品の `kind` の一覧）/ `NON_DIAGRAM_PLACED_KINDS`（そのうち図の部品の形の一覧〔`DIAGRAM_FIGURE_SCHEMAS`〕に入れず、部品名で主役に指す部品）/
  `LEAD_FIGURE_KINDS`（主役として申告・記録される `kind` の一覧。`PLACED_FIGURE_KINDS` に、`slides` でだけ主役になる `table` を足したもの）/ `LeadFigureKind`（その型）
- **定義**: **主役の欄に置ける内容部品**。置ける種類は識別子の一覧が正典で、図の部品に、部品名で指す部品（選択肢の比較・決定の一覧・確認済みの場面・計測値の分布・原因の連鎖・停止の状況・タスクの依存図・レビューの指摘・問いを持つ確度つきの主張など）を
  足していく（決定は ADR 0112 論点 3・6）。1 つのレポートに 1 つ
- **注記**: `slides` では1枚目の `Slide` の `visual` に置いた図の部品が主役の部品。濃淡（`heat`）つきの表もそこに置けば主役の部品になる（`Report.figure` には置けない）。
  `heat` の無い表・配置の部品・`visual` なしは主役の申告なし（`unrecorded`）に数える
- **避ける言い方**: 主の図（図の部品に限るときは「図の部品」）、メインの部品

### 変更のラベル

- **英語識別子**: `changeSummary`（型は `ReportChangeSummary`、配る出来事は `report-change-summary`）
- **定義**: **`task` のある最終レポートの作業の記録の「変えたファイル」の畳みの題に出す「n ファイル +a −b」**。依頼の頭の HEAD から
  `git` の `numstat` で tsukumo が数え（件名が `<タスクID>:` のコミットだけ。絞れないときは範囲全体で、数の後ろに
  「※他の変更を含みうる」を添える）、モデルには書かせない。数えられないときは出さない。
  触ったファイルの一覧（`changed`）も運び、最終レポートの頭の「変えたファイル」の畳みで出す
  （`docs/architecture/display/conclusion.md`「`task` のある最終レポートだけ、結論の直後の作業の記録の「変えたファイル」に「n ファイル +a −b」を出す」）
- **避ける言い方**: 変更の札（以前の呼び名）、diffstat、差分の統計

### 中間レポート

- **英語識別子**: `interim`（`MainViewStep.interim`）
- **定義**: **ターンの途中で出たレポート**。出どころは2つ: 1つのターンで `report` ツールが何度か
  呼ばれたときの最後でない呼び出し（`src/browser/domain/main-view/main-view.ts` の `selectToolReports`）と、
  フェーズを進めた `work_plan` の**フェーズのまとめ**（委譲中は `phase_result` では空で、メインが同じ位置で渡す `work_plan` の `phaseSummary` がフェーズのまとめになる。
  `docs/architecture/display.md`「ワークプラン」）。メインビューには印を付けた枠で残る。通った
  `report` はそこで SDK のターンを閉じるので、`report` からの中間レポートはバックグラウンドタスクや委譲の返却で
  始まる続きのターンをまたいで生まれる。フェーズのまとめからの中間レポートは1つのターンの中で生まれ、届いた
  時点で中間と決まるのでターンが動いているあいだも出る
- **注記**: レーンの返却のまとめ（`lane-work-plan` の記録の `phaseSummary`）も出どころになる。レーンの印（`MainViewLaneMark`。タスク ID `taskId` と縁の線 `edge`）を持ち、
  見出しの頭のタスク ID と左の縁の線で2本を見分ける。規則は `docs/architecture/display/work-plan-timing.md`「フェーズが移ったときの中間レポート」が正典
- **注記**: `report` もフェーズのまとめも無いターンには中間レポートは無い（最後の本文だけを出す）。規則は
  `docs/architecture/display.md` 4.2 が正典
- **注記**: 中間レポートは全部、利用者が畳める `<details>` にする（既定は開いた形。`MainViewStep.mark` の `interim-kept` /
  `interim-folded` / `firstLine`）。最新の1件も同じ。規則は `docs/architecture/display.md`
  4.2 が正典
- **避ける言い方**: 途中経過、進捗レポート、速報

### 草稿

- **英語識別子**: `draft`（`MainViewDraft`。描く部品は `DraftReport`）
- **定義**: **書いている途中の `report` を、確定する前に描いたもの**。最終レポートと同じ紙に、届いた部品を届いた順に出す。
  記録ではなく、同じ呼び出しの確定版が出ると入れ替わる。根の `Report` が届く前は、白紙の紙（結論と節1つぶんの骨組み）を出す
- **注記**: 見出しの行のラベルと読み上げの名前は「書きかけのレポート」。目次と書き上げる演出の対象にしない。決めは
  `docs/architecture/adr/0040-report-staged-drawing.md` と `docs/architecture/adr/0064-report-draft-paper-and-margin-on-demand.md`
- **避ける言い方**: 下書き（入力欄へ入る依頼の文を指す）、プレビュー

### 骨組み

- **英語識別子**: `pending`（`MainViewDraftPending`。描く部品は `PendingPart`・`PendingHeading`・`PendingPaper`）
- **定義**: **草稿で、まだ届いていない部品の場所に置く、字の無い薄い帯**。紙に置くのは1か所だけで、場所は次に届く見込みの部品
  （親に名指されたのにまだ届いていない部品のうち、紙の順で先頭のもの）。根の子なら見出しと本文2行、節の中の部品なら本文2行の形
- **注記**: 読み上げには出さない。書いている途中であることは、草稿の紙の `aria-busy` が言う。動きを減らす設定と
  演出の速さ「切る」では明滅させない
- **避ける言い方**: プログレスバー（進み具合の割合を言う部品。骨組みは割合を持たない）、スケルトン（カタカナだけだと部品の名前と読める）、
  待ちの欄（紙の末尾に置いていた以前の形）

### 経過の畳み

- **英語識別子**: `progressFold`（`progressFoldSummary`）
- **定義**: **最終レポートのある閉じたやり取りで、最終レポートの下に置く1つの畳み**。中に中間レポートを
  届いた順に畳める形（既定は開いた形）で入れ（最終レポートより前のセリフ・補足の投稿・質問の記録も同じ並びに入る。広い画面では質問の記録は聞いた1行と答えの投稿の2行になる。依頼の投稿と最終レポートより後ろのセリフは入れない）、`<summary>` は「経過 n 件」（n は中間レポートの数）に
  「 · セリフ s 件」「 · 質問 m 件」「 · 補足 k 件」とフェーズの所要を添える。
  働くあいだと、最終レポートの無いまま閉じたやり取りには置かない。規則は `docs/architecture/display.md` 4.2 が正典
- **避ける言い方**: 履歴、ログ（雑談のログ・診断ログと紛れる）

### お願い

- **英語識別子**: `favor`（`report` ツールの引数の名前。描くときは `note-favor` の部品）
- **定義**: **キャラクターから利用者への1件**。利用者にしか決められない・できないこと
  （判断・作業・情報）を、`report` の `favor` に1つだけ入れる。**作業を終えた・止めたあとに残るものに限り**、
  作業の途中で利用者の対応が必要なときは `report` を呼ばず `AskUserQuestion` で質問する。レポートの最後に印を付けた部品で描かれ、
  「お願い」のラベルは tsukumo 側（`src/browser/features/report/renderer/notation.tsx`）が
  文字として付ける
- **注記**: **向きが「依頼」と逆。** 依頼は利用者からキャラクターへ、お願いは
  キャラクターから利用者へ向く
- **注記**: **レポートが正典**で、`speak` の側では「お願いがある」ことだけを言う（中身を二重に
  書かない）。**無いターンでは置かない**。規約は `src/server/report/core/prompt/report-notation.ts` と
  各パックの `persona.md`
- **避ける言い方**: 依頼（逆向き）、質問（選択肢を出して答えを待つ
  `AskUserQuestion` は別物で、そちらは `PendingAsk`）、宿題・TODO（やり残しと読める）

### お願いの選択肢

- **英語識別子**: `favorOptions`（`report` の `Report` の欄。要素の形は `favorOptionSchema`）
- **定義**: お願いの本文の下に札として並ぶ、利用者が選べる案。要素は名前（`name`）・押すと入力欄へ入る下書き（`draft`）・選ぶと何が起きるかを言う短い字（`result`。省ける）・勧める印（`recommended`）・戻せない印（`irreversible`）。3つまでで、勧める印は1つまで。`favor` が無いのに渡すと差し戻す
- **注記**: 押しても送らず、下書きを入力欄へ足すだけ（ADR 0051）。押せるのは最新のやり取りの最終レポートだけで、過去のやり取りと「広げる」の板では名前と結果の字だけを出す。戻せない印のある選択肢があるときは、札の上に注意の行を1つ立て、その札には質問の画面と同じ「⚠ 戻せない」の印を添える（わけは書き手が `favor` の本文に書く）
- **避ける言い方**: 質問（`AskUserQuestion` の選択肢は別物）

### したこと

- **英語識別子**: `workDone`（`report` の Report の欄の名前。面の頭の値 `MainViewSurfaceHead.workDone`）
- **定義**: `task` を渡すレポートで、タスクで実際にしたことを1段落で書く欄。読み手が知っている語（ファイル名・関数名）から書き、結論の言い直しにしない。省いてよく、省くと空文字
- **注記**: 最終レポートの作業の記録（したこと／変えたファイル／確かめたこと。狭い画面と過去のやり取りでは、これに「かかった時間」が加わる4行）の1行目になる値。`task` の無いレポートに書くと差し戻す（`work-done-without-task`）

### やっていないこと

- **英語識別子**: `notDone`（`report` の Report の欄の名前。面の頭の値 `MainViewSurfaceHead.notDone`）
- **定義**: タスクで手を付けなかったことの文字の並び。やっていないことが無いときは空の並びを渡し、省いたこととは区別する（「無い」と言うことと、黙っていることは別）。省いてよい
- **注記**: `task` を持つレポートで省くと、数えるだけの条として数える（差し戻さない）。確かめなかった事項（`Claims`）と、`HaltPoint` の `steps` の未着手・停止の段階は書かない（分担は `docs/architecture/display/conclusion.md`「同じ事項は1つの欄にだけ書く」）

### 計測条件

- **英語識別子**: `keyFigureConditions`（`report` の `Report` の欄。形は `keyFigureConditionsSchema`）
- **定義**: 結論の直下の数のカード（`keyFigures`）の数を、どの条件で計測したか。回数（`runs`。1 以上の整数）・対象（`subject`）・手段（`method`。コマンドや道具）・時刻（`at`。省ける）に分けて渡す。欄そのものは省けるが、渡すなら回数・対象・手段の 3 つが必須
- **注記**: 数のカードの直下に 1 行で、ラベル「計測条件」に続けて回数・対象・手段・時刻を中黒で並べる。`keyFigures` が無いのに渡すと差し戻す。差し戻しのあとの出し直しで省くと前の値を引き継ぐ（ADR 0112）

### 検証結果

- **英語識別子**: `checks`（`report` ツールの引数の名前）/ `ReportCheck`（1項目。
  `src/shared/report/report-check.ts`）/ `ReportCheckStatus`（`ok` / `ng` / `unobserved` / `blocked`）/
  `howToVerify`（確かめ方。`unobserved` の行で、知らない人が繰り返せる手順）/
  `supports`（裏づける節。節の `id` の並び。省ける）/ `REPORT_CHECK_MARKS`・`REPORT_CHECK_WORDS`（状態の記号と語）/
  `REPORT_STATUS_WORDS`（表・格子などの状態の語）
- **定義**: **そのターンで何をどう確かめたか**（テスト・型検査・手で見たこと）。1項目は
  状態（`status`）・何で確かめたか（`label`）・結果の数（`figure`）・打ったコマンド（`command`）・
  理由（`detail`）・確かめ方（`howToVerify`）・裏づける節（`supports`）で、`report` の `checks` に並べて入れる。tsukumo が結論のすぐ下の
  合図の行に総括行を出し、失敗・停止・未確認の行だけを開き、通過の行は1行に畳む。状態は記号と語
  （✓ 通過 / ✕ 失敗 / ？ 未確認 / ⊘ 停止）の両方で見せる
- **注記**: **検証をしていないターンでは渡さない**（総括も出ない）。確かめなかった・飛ばしたものは
  `unobserved`、前提が止まって確かめられなかったものは `blocked` にし、理由は `detail` に書く。確かめ方は `unobserved` の行だけ `howToVerify` に書く。`conclusion` と `sections` には書かない（規約は
  `src/server/report/core/prompt/report-notation.ts` の「確認済みの事項は断定し…」の条）。規則は `docs/architecture/display.md` 4.2 が正典
- **避ける言い方**: テスト結果（型検査や目視も入る）、確認結果

### 合図の行

- **英語識別子**: `verdict`（描く印の名前。`src/browser/domain/report/report-notation.ts` の `REPORT_DRAWN_MARK_NAMES`）
- **定義**: レポートの結論のすぐ下に置く、検証結果の部品（総括行と、失敗・停止・未確認の行と、通過の行の畳み）
- **注記**: 検証の無いレポートでは出ない。お願いがあれば、狭い画面（760px 以下）では総括行の右端に、末尾のお願いへ飛ぶ「お願い 1 ↓」の印を置く。広い画面では置かず、入力欄の上の帯が知らせる。
  規則は `docs/architecture/display/check-result.md`「検証結果は、総括行と開く行で描く」が正典
- **避ける言い方**: サマリー行（何の要約か分からない）、委譲の返却（別の語。委譲先からの知らせ）
