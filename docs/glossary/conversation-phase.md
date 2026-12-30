# 用語集: 会話の画面の局面とカード

ステータス: **正典**。入口は `docs/glossary.md`（用語集の方針と、子のファイルの一覧）。

責務: 会話の画面がいまどの場面にあるか（局面）と、そこに出すカードや行（いまの作業・依頼の手順・失敗の表示・進み具合のプログレスバー・お伺い・自動判定の拒否・一度だけの許可・答え待ちのカード・添え書き・始め方の一覧・おすすめのカード・依頼の全文・畳んだカード・開いたやり取り・移動の要求・タブの知らせ・知らせの事象・組・いまの一言・初回の説明・答え直す・用件へ移る口）の用語を持つ。
読む時: 会話の画面の局面と、そこに出すカードを指す語の表記に迷ったとき。
直す時: この範囲の用語を足す・識別子を変えるとき（用語はこの子に足し、親には足さない）。

## 表示

### いまの作業

- **英語識別子**: `current-work`（置かれる機能。`src/browser/features/current-work/`）
- **定義**: tsukumo がいま何をしているかを表す状態の語と印（作業中 / 答え待ち / 振り返り中 /
  バックグラウンドで作業中 / 依頼待ち / 止まっている。`docs/architecture/screen-design.md` 13.9）
- **注記**: **会話の画面の仕事では、進み具合のプログレスバーが持つ**。狭い画面の雑談と
  ほかの画面は、画面の頭の状態の語が持つ
- **注記**: **失敗したツールの引数と出力を読める場所は、進み具合のプログレスバーの「手順」から開く工程表の失敗した行**
- **避ける言い方**: いまの作業の札（以前の呼び名）、ピル、ステータスバッジ、インジケーター（形の名前で、何を出すかを言わないため）

### 依頼の手順

- **英語識別子**: `turnStep`（一覧を導く関数は `src/browser/domain/turn-step.ts` の
  `currentTurnSteps`）
- **定義**: いちばん新しい依頼（ターン）の中で claude が呼んだツール1回ぶん。済み / 実行中 /
  失敗 のどれかで、ツール名と対象（`summarizeToolInput` の要約）を持つ
- **注記**: **範囲は依頼1つ**で、「直近の何件」ではない。状態に別の入れ物は持たず、
  セッションの記録（`records`）から最後の依頼より後のツールの記録を拾って導く
- **避ける言い方**: ステップ（メインビューの `MainViewStep` は本文の区切りで、別のもの）、
  アクティビティ、ログ（「会話のログ」は雑談の画面の語）

### 局面

- **英語識別子**: `ConversationMoment`（値は 迎える `greet` / 働く `work` / 尋ねる `ask` /
  渡す `deliver` / つまずく `stumble`。導く関数は `src/shared/session/conversation-moment.ts`）
- **定義**: 仕事のセッションの会話の画面が、いまどの場面にあるか。セッションの状態から導き、
  メインビューに出す中身（始め方の一覧 / 働くあいだのカード / レポート）を決める
  （`docs/architecture/screen-design.md` 13.13）
- **注記**: 局面は5つだが中身は3つ。尋ねるは進み具合のプログレスバーの今のフェーズが答え待ちになり、答えるカードが本文に出る形、
  つまずくはレポートの頭に失敗の表示が付く形で、中身そのものは替わらない。いま出している中身は `MainViewContent`
  （値は `welcome` / `work` / `report`。`src/browser/components/page/conversation/stores/main-view-content.ts`）で、局面からは導けない
  （送った・閉じたの遷移でしか変わらず、閉じたあとの続きのターンでもレポートのまま残る）
- **避ける言い方**: フェーズ（ワークプランのフェーズ・`WorkPhase` と紛れる）、モード（仕事 / 雑談の切り替えと紛れる）

### 失敗の表示

- **英語識別子**: `TurnFailureBlock`（`src/browser/components/page/conversation/components/main-view/turn-failure-block.tsx`）
- **定義**: 失敗で終わったやり取りのレポートの頭に出す表示。何が起きたかを人の言葉で言い、次の手
  （同じ依頼を入力欄に戻す・利用上限の戻る時刻を示して入力欄に戻す・失敗した手順を見る）を押せる
- **注記**: 次の手はどれも入力欄に戻すか一覧を開くだけで、送らず、自動では再開しない
  （`docs/architecture/screen-design.md` 13.13「失敗の表示」）
- **避ける言い方**: エラー表示、エラーバナー（中身が理由だけに読める）

### 進み具合のプログレスバー

- **英語識別子**: `WorkStrip`（`src/browser/components/page/conversation/components/work-strip/work-strip.tsx`）、下線の区間 `WorkStripSegment`（`src/shared/session/work-segment.ts`）、概況 `WorkStripOverview`・`workStripOverviewOf`（`src/shared/session/work-strip-overview.ts`）
- **定義**: 会話の画面のメインビューのカードに載せる、状態の印と見出し（作業中は今のフェーズの名前、ほかは「返事を待っています」「止めました」「失敗しました」「できました」）・
  作業中でない状態の一文・下線の区間の並びと位置「今/全体」・経過と、依頼の手順の一覧を開くボタンを持つ2段の横のプログレスバー。作業中は下段にいまの手順の一文を持つ。
  区間を押すと、吹き出しは出さず、押した区間の下にそのフェーズの詳細が重なって出る。
  レポートに入れ替わったあとは「できました · 所要 …」で残る
- **注記**: **本文ではない**（進行中の本文は出さない、の対象外）。ワークプランの無いターンでは出さない。
  会話の画面では、いまの作業のカードの代わりにこれが進行を見せる（作業の地図・浮かぶカード・
  レポートの「進み具合」を置き換えた。`docs/architecture/screen-design.md` 13.13「進み具合のプログレスバー」）。
  カードの中の配置先は `docs/architecture/display.md` 4.2「各表示物」のメインビューの項
- **注記**: 狭い画面（760px 以下）では出さず、同じものを画面の頭の2行が持つ
- **避ける言い方**: 作業の地図（置き換えた前の案）、進捗バー、ステッパー、ダッシュボード

### 表示するレーン

- **英語識別子**: `LaneView`（画面が描くレーン1本。**レーンのワークプラン**に題と状態を足した形。`laneViewsOf` が導き、状態の印・語は `LANE_STATUS_LOOK`。`src/browser/components/page/conversation/domain/lane-view.ts`）、
  `ShownLane`・`shownLaneOf`・`useShownLane`（進み具合のプログレスバーに出すレーンと、全部のレーン。レーンの無い依頼は `none`、全部のレーンが決着した依頼は `all-settled`）、
  `LaneTab`・`laneTabsOf`（ピルの上段のタブ1つ。タスク ID・状態・印・選んだタブの位置・題・読み上げの名前を持ち、「メイン」、レーンの開始の順に並ぶ。`work-strip/domain/lane-tab.ts`）、
  `LaneTabFit`・`laneTabFitOf`（測った幅から選ぶ、上段に出すタブと「ほか」の形。選んだタブは必ず残し、済んだ・止めた・動いているの順に、同じ状態では開始の遅いレーンから「ほか」へ送る）、
  `OtherLaneMark`（選んでいないレーン1本の印。動いているレーンは済んだ区間の割合を持つ横棒 `bar`、済んだレーンは `check`、止めたレーンは `square`。`laneTabsOf` が導き、タブが ID の左に出す）、
  `LaneRowModel`・`laneRowOf`（レーンの1行の値。`work-strip/domain/lane-row.ts`）、
  `LaneRow`（レーンの1行。印・タスク ID・題・今のフェーズの名前・位置を、列の幅をそろえて並べる部品。広い画面の「ほか」の一覧の行と「手順」の面の開いていないレーンの行。`work-strip/lane-row.tsx`）、
  `LanePick`（利用者がタブ・「ほか」の一覧・「手順」の面で選んだレーン。面の工程表で行や手元を開いたときも、開いているレーンを選ぶ。`follow`〔追随〕と `picked`。`src/browser/components/page/conversation/stores/lane-pick.ts`）、
  `laneStopReasonOf`（止めたレーンの止めた事情。失敗の語の表 `stopReasonWordOf` を読む。`work-strip/domain/lane-stop-reason.ts`）、
  `laneDiagramsOf`（「手順」の面のレーンの並び。開いたレーンは工程表、ほかは1行。`work-strip/domain/lane-diagram.ts`）、`laneActivitySourceOf`（いまの手順の一文といまの行の源を、表示するレーンの実行に絞る。`shownActivitySourceOf` が、表示するレーンの実行が動いているときだけ通す）、`newestSteppedRunOf`（最も新しく手順が始まった実行）
- **定義**: 1つの依頼に**レーン**が2つ以上あるとき、進み具合のプログレスバーが今の形で描く1本。選ぶ前は最も新しく手順が始まったレーンに追随し、
  利用者がタブか「ほか」の一覧で選んだら、そのレーンが決着（済んだ・止めた）するまで選択を保つ。決着したレーンは止めた・済んだの区間で描き、目安の残りといまの手順の一文を出さない。
  見出しは止めたレーンが「<フェーズの名前>で止めた」、済んだレーンが「マージ済み」で、止めたレーンは一文の代わりに止めた事情（`error` のエージェントのうち最後に始まったものの失敗の語。無ければ一文なし）を失敗の色で出す。
  全部のレーンが決着したら、プログレスバーはメインのワークプランを出し、タブを出さない。「手順」の詳細はレーンを開始の順に並べ、どのレーンも開かず、行を押したレーンだけを開く
- **注記**: 選択は記録に持たず、画面の状態として持つ。レーンの状態は `laneStatusOf` から読み、部品で導き直さない。レーンの無い依頼の表示は変えない
  （`docs/architecture/adr/0130-lane-progress-contract-and-pill-dropdown.md` 論点 4）
- **避ける言い方**: 選択中のタスク

### 工程表

- **英語識別子**: `ProcessSheet`・`processSheetOf`（`src/browser/components/page/conversation/components/work-strip/domain/process-sheet.ts`）、
  `SheetStage`（行1つ。`key` はピルの区間の `key`）、`SheetBody`（行を開いた中身）、`SheetOpening`（面の開閉の材料）、`StageHand`（手元。エージェントの手順かメインの手順。`work-strip/domain/process-sheet-hand.ts`）、
  `AgentBand`（エージェント1つの担当のバッジ）、`BandTail`（バッジの末尾の語の材料）、`OthersBand`（「ほか n 件」）、
  `AgentBandGroup`・`bandGroupsOf`（エージェントの群と、`phaseIds` で引けない群の行を組む。群は行の位置 `first` と受け持つ範囲 `span` を持つ。`work-strip/domain/band-group.ts`）、
  `SheetTouch`（利用者が工程表で開いたもの。持ち主 `SheetOwner` の工程表が開いているあいだだけ効く）、
  `OpenedStage`（今の行のほかに開いた行。この3つは `src/browser/components/page/conversation/stores/work-strip-step-list.ts`）
- **定義**: 「手順」の面の縦の並び。レーンの無い依頼はメインのワークプラン、レーンのある依頼は開いたレーンのワークプランで描く。
  行はピルの区間と同じ並びと数で、エージェントと手順はどれも1つの行だけが持つ。今の行は開いたままで、ほかの行は押すと1つだけ開く
- **注記**: どの行・畳み・手元が開いているかは `processSheetOf` だけが決める（`docs/architecture/adr/0184-two-row-pill-lane-tabs-and-process-list.md` 論点 5〜7）
- **避ける言い方**: フェーズの一覧（まとめだけの前の一覧の語）、ステッパー、1段の図（レーンを描いていた前の図の語）

### メインの工程

- **英語識別子**: `MainLine`・`mainLineOf`（`src/browser/components/page/conversation/components/work-strip/domain/main-line.ts`）、`MainLineStage`（項1つ）
- **定義**: レーンのある依頼の「手順」の面で、レーンの並びの下にメインのワークプランを1行で出す並び（「✓ 着手 → ● レーン 3本 決着 1 → ○ まとめ」）。手順のある項は押すと行の下に手元を開く
- **注記**: メインの工程表（`ProcessSheet`）の行の名前・状態・手元だけを読む。メインの工程表を「メイン」の行の場所に開いているあいだは出さない

### いまの手順の一文

- **英語識別子**: `NowStepStatement`（`src/browser/components/page/conversation/components/work-strip/domain/now-step-statement.ts`）
- **定義**: 広い画面の進み具合のプログレスバーの下段に出す、いまの手順の対象（道具の手順。動詞は付けない）か動詞の敬体の文と、手順の秒。
  文は `nowStepStatementOf` が言う
- **注記**: ターンが走っているあいだはいつも出し、続きのターンでも出す。答え待ち・止めた・失敗・完了は状態の表の一文が持つ。
  回る印は持たない。狭い画面は流れの末尾のいまの行（1行目は `workActivityOf`）が言う。
  どの源を言うかの優先順は選択の関数 `pickWorkSource` が持ち、`nowStepStatementOf` と `workActivityOf` は選んだ源を画面ごとの文にする写像
- **注記**: 対象のパスの基準は、その手順を実行したエージェントの作業ディレクトリ（ワークフローのエージェントはフックの入力の `cwd`、メインは会話の作業ディレクトリ）。
  基準の下は相対パス、外は絶対パスで出す。外すのは表示の要約（`summarizeToolInput`）だけで、記録の入力と Bash のコマンドは書き換えない。
  手元の行・いまの行・手順の一覧の行も同じ形（`docs/architecture/adr/0131-other-lane-marks-and-one-open-lane.md` 論点 1）
- **避ける言い方**: いまの行（狭い画面の流れの末尾の行の名前）、ピル、2行目（進み具合のプログレスバーにあった配置先の名前）、実況

### いまの行

- **英語識別子**: `NowLine`・`nowLineOf`（`src/browser/components/page/conversation/components/main-view/domain/now-line.ts`）。1行目の中身は `WorkActivity`・`workActivityOf`（`src/browser/components/page/conversation/domain/work-activity.ts`）。1行目の源は `PickedWorkSource`・`pickWorkSource`（`src/browser/components/page/conversation/domain/work-source-pick.ts`）が選ぶ
- **定義**: 狭い画面（760px 以下）の作業中だけ、流れの末尾に置く1〜2行。1行目は差し色の丸 ● と、いましていること（レポートを書いている途中 → 走っている手順 → バックグラウンドタスク → 考えている、の優先順の1つ）。
  2行目は中抜きの丸 ○ と「バックグラウンドで <バックグラウンドタスクの要約>」で、1行目の出どころがバックグラウンドタスクでなく、バックグラウンドタスクがあるときだけ添える
- **注記**: 2行目の有無は `WorkActivity` の出どころの判別子（`kind`）で決め、1行目の字では決めない。
  答え待ち・草稿のあいだ・過去のやり取り・広い画面では出さない（答え待ちは答え待ちのカードが、広い画面はいまの手順の一文が言う。`docs/architecture/adr/0108-phone-work-stream.md` 論点 3）
- **避ける言い方**: いまの段、いまのフェーズ（外した見出しの名前）、実況

### 目安の残り

- **英語識別子**: `RemainingEstimate`・`remainingEstimateOf`（`src/shared/session/remaining-estimate.ts`）
- **定義**: 同じ依頼の中で済んだ区間の所要の最短と最長から出した、残りの幅（「あと 3〜5分」）。進み具合のプログレスバーの位置の右に出す
- **注記**: 済んだ区間が無い・範囲の数が未定・答え待ち・止めた・失敗・完了・ワークプランの無いターンでは出さない
- **避ける言い方**: ETA、残り時間

### お伺い

- **英語識別子**: `Inquiry`（中身は `PendingAsk` の許可要求と質問。質問は添え書きの並び `briefs` も持つ。質問1問の型は `Question`〔`src/shared/session-driver/question.ts`〕で、サーバの機能は `src/server/question/`）
- **定義**: 許可要求と質問を同じ形で出すカード。メインビューの本文に出し、番号つきの選択肢で答える
  （配置先は `docs/architecture/display.md` 4.2「各表示物」のメインビューの項）
- **注記**: 狭い画面（760px 以下）では本文に出さず、答え待ちのカードで答える。添え書きはボトムシートの中で1列の形に読む
- **避ける言い方**: 答え待ちの箱（入力欄の上にあった許可の箱の名前）、ダイアログ、プロンプト

### 自動判定の拒否

- **英語識別子**: `PermissionDenial`（状態は `SessionState.permissionDenials`、イベントは `permission-denied`・`permission-denial-settled`）
- **定義**: auto mode の分類器（自動判定）に拒否されたツールの呼び出し1件。ツール名・理由の要約・`tool_use_id`・サブエージェントの中なら `agent_id` を持ち、
  答え待ちが無いときにお伺いの種類「自動判定」として「一度だけ許可」「断る」で答える（`docs/architecture/adr/0088-auto-mode-denial-as-once-grant.md`）
- **注記**: 呼び出しの入力と拒否の文は持たない（会話の内容）。`PendingAsk` とは別の並びで、待っている `canUseTool` は無い
- **避ける言い方**: 拒否の許可要求、ブロック

### 一度だけの許可

- **英語識別子**: `DenialGrants`（駆動の側の印。`src/server/session-driver/core/denial-grant.ts`）
- **定義**: 自動判定の拒否に「一度だけ許可」と答えたときに立てる印。同じツール・同じ入力の次の1回だけを、PreToolUse の `ask` から `canUseTool` で利用者に聞き直さず通し、使ったら消える
- **注記**: 許可を知らせる差し込みの発言を受け取ったターンが終わるまでに打ち直しが来なければ捨てる。常設の allow の規則は足さない
- **避ける言い方**: 常に許可、許可の規則

### 任せる

- **英語識別子**: `entrust`（答えの種類は `QuestionAnswer` の `kind: "entrusted"`、画面の操作は `onEntrust`）
- **定義**: 質問のカードで、いま見ている1問の判断を Claude に任せて答えを確定し、次の問へ進む（最後の問なら送る）操作。
  SDK へ返す文は「おすすめがあればそれを、無ければあとで戻せる選択肢を選んで進め、何を選んだかを伝える」旨で、`pending-answer.ts` の1か所が組む
- **注記**: 問ごとに押す（残りをまとめて任せる口は無い）。許可要求のカードには出さない。入力欄の字は答えに使わず、下書きのまま残す。
  答えた質問は、広い画面では答えの投稿の札が「任せた」になり、その問の行は「題: 任せた」と出る（狭い画面の札ではその問の答えの行に「任せた」）
- **避ける言い方**: 委譲（`delegate`・`delegated`。サブエージェントへの委譲を指す語なので使わない。`docs/glossary/delegation.md`）、スキップ

### 答え待ちのカード

- **英語識別子**: `PendingAskCard`
- **定義**: 狭い画面（760px 以下）で、答え待ち（許可要求・質問）のあいだだけ入力欄のすぐ上に固定するカード。「？ 答え待ち」の字・問い・
  おすすめの理由の1行（`recommended` のある質問だけ）・等幅のバッジの並び（「ほか n」）・高さ 44 の答えのボタンと「任せる」を持ち、押した瞬間に答える（複数選択を除く）
- **注記**: 中身はお伺いと同じ `PendingAsk` で、狭い画面ではお伺いのカードの代わりに出す（同じものを2箇所に出さない）。
  添え書きは「詳しく」からボトムシートで読む（`docs/architecture/screen-design.md` 13.9「狭い画面（760px 以下）」）
- **避ける言い方**: 答え待ちの札（以前の呼び名）、答え待ちの箱（無くした許可の箱の名前）、質問カード、プロンプト

### 添え書き

- **英語識別子**: `QuestionBrief`（1問ぶん。選択肢1件は `QuestionBriefOption`、事実1件は `QuestionBriefFact`、
  おすすめの理由と確度は `QuestionBriefRecommended`。`src/shared/session-driver/question-brief.ts`）/
  `FigureBlock`（図に使える部品。`src/shared/report/report-block.ts` の `figureBlockSchema`）
- **定義**: `question_brief` ツールで質問の前に渡す、1問ぶんの判断の材料。聞く理由 `whyAsk`（書き手だけで決められない理由。1〜2文）・
  事実 `facts`（利用者がまだ見ていない事実。1〜5件。1件は `text` と、出どころ `basis`〔`checked`＝このターンで打って確かめた・
  `copied`＝文書やタスクの本文から引用した〕）・おすすめの理由 `recommended`（`reason` と、確度 `certainty`〔`high`・`medium`・`low`〕。
  おすすめが無ければ省く）・選択肢ごとの戻せない印 `irreversible`・図 `figures`（`list`・`table`・`compare`・`mermaid`・`code`・
  `image` の部品。2つまで）
- **注記**: 選択肢は `label`（末尾のおすすめの印を外した字。「その他」は除く）で質問の選択肢と突き合わせ、
  合ったときだけ答え待ちの `PendingAsk.briefs` に載ってお伺いのカードに出る。合わない添え書きは捨てて、質問は
  添え書き無しで出す。どの選択肢を勧めるかは `label` 末尾のおすすめの印だけが持ち、`recommended` は選択肢を名指さない。
  答えたあとの質問の記録には畳んで残す（広い画面の聞いた1行は「聞いたときの詳細」、狭い画面の札は「質問のときの詳細」）。
  `recommended` は、おすすめのカードの `recommendation`（始め方の一覧の機能・状態の欄・イベント）とは別のもの。
  `facts` の `basis` と `recommended` の `certainty` は、確度つきの主張（`docs/glossary/block.md`）の同じ名の欄とは値が違う
- **避ける言い方**: 補足、プレビュー（`preview` は選択肢の Markdown の本文で別物）、説明（`description` と紛れる）

### 始め方の一覧

- **英語識別子**: `Welcome`（カード1枚の表示は `CandidateCard`）
- **定義**: 迎える局面（そのセッションにやり取りが1件も無いとき）のメインビューに出す、おすすめのカード3枚と
  「ほかの始め方」。「始める」とキー 1・2・3 は、送る依頼の文を見せる確認を開き、確認の「頼む」で入力欄を経由せず送る
- **注記**: カードの並びは「おすすめの順」で決まり、理由の1行は下の「おすすめのカード」が運ぶ。
  広い画面ではカードの並びをメインビューの上下の中央に置く
- **避ける言い方**: 迎える口（「口」が何を指すか伝わりにくいため改めた旧称）、スタート画面、ホーム（選ばないと進めない画面ではない）

### おすすめのカード

- **英語識別子**: `recommendation`（機能 `src/server/recommendation/`・状態の欄・イベントは
  `recommendation-changed`）。1枚は `RecommendationCard`、理由を書く元の1件は `RecommendationCandidate`
- **定義**: 始め方の一覧に並べる始め方（前回の続きと、おすすめの順で先頭に来る着手できる未着手のタスク）の
  各枚に添える理由の1行。バックグラウンドの使い捨ての `query()`（`haiku`）が書く。並びは運ばない
- **注記**: 理由は「効き目」「軽さ」「つながり（前の作業の続き）」のどれかが分かる言い方にし、数を
  競わせない。候補が同じあいだは `~/.tsukumo/recommendation.json` の結果を使い回す。作り方は
  `docs/architecture/screen-design.md` 13.13「おすすめのカードの中身」
- **避ける言い方**: おすすめの札（以前の呼び名）、提案（見直しの提案と混ざる）、推薦、ランキング

### おすすめの順

- **英語識別子**: `recommendationOrder`（`src/shared/recommendation/recommendation-order.ts`）
- **定義**: 着手できる未着手のタスクを、始め方の一覧に並べる順。決め手は上から、緊急度の高いもの・
  重要度の高いもの・待っているタスクの多いもの・難しさの軽いもの・新しく登録されたもの
- **注記**: タスク一覧だけから決まり、問い合わせを待たない。画面のカードの並びと、理由を書く候補の
  両方がこの順を使う
- **避ける言い方**: 既定の並び（理由が届くまでの仮の並びを指した旧称。いまは届いたあとも同じ並び）、ランキング

### 依頼の全文

- **英語識別子**: `RequestBlock`（`src/browser/components/page/conversation/components/main-view/request-block.tsx`）
- **定義**: メインビューの本文の頭に、見ているやり取りの依頼の全文と
  添えた画像を出す表示。見出し「依頼」がページの `h2`。1行に畳み、「全文」で開いて畳み直せる
- **注記**: カードの頭の題の行を無くしたときに置いた。列の行には依頼の1行目だけを出す。
  配置先と規則は `docs/architecture/display.md` 4.2「各表示物」のメインビューの項、形は `docs/architecture/screen-design.md` 13.3
- **避ける言い方**: 依頼の塊（以前の呼び名。「塊」は report の本文の部品と紛れるため改めた）、依頼の続き、題の行（無くしたカードの頭の部品）

### 畳んだカード

- **英語識別子**: `FoldedTurn`（出す値。`src/browser/components/page/conversation/components/main-view/domain/folded-turn.ts`。部品は `FoldedTurnCard`）
- **定義**: メインビューの並びで、最新と直前の2件より古いやり取りを、依頼・結論・時刻と所要・図や画像の件数だけにしたカード。押すと全文が開く
  （`docs/architecture/adr/0185-continuous-turns-with-folded-cards.md` 論点 1〜3）
- **注記**: 開いたあとは同じ要素が1行の行になって全文の上に残り、もう一度押すと閉じる
- **避ける言い方**: 要約カード（要約を新しく作るのではなく、届いた結論を出すため）

### 開いたやり取り

- **英語識別子**: `useOpenedTurns`（`src/browser/components/page/conversation/stores/opened-turn.ts`）
- **定義**: 畳んだカードのうち、手で開いたものの番号。手で閉じるまで、ほかのやり取りへ移っても新しいやり取りが始まっても開いておく
- **注記**: 保存しない。リロードか別のセッションへの切り替えで空になる
- **避ける言い方**: 選んだやり取り（`activeTurnId`。見ているやり取りで、開閉とは別）

### 畳み終えたやり取り

- **英語識別子**: `useFoldedTurns`（`src/browser/components/page/conversation/stores/folded-turn.ts`）
- **定義**: 最新と直前の2件より古いやり取りのうち、カードに畳んでよくなったものの番号。読む範囲の外に出て、中にフォーカスも選択も無いときに加わる
  （`docs/architecture/adr/0185-continuous-turns-with-folded-cards.md`）
- **注記**: 保存しない。リロードか別のセッションへの切り替えの直後は、古いやり取りの全部が入る

### 移動の要求

- **英語識別子**: `TurnTravel`（`src/browser/components/page/conversation/stores/turn-travel.ts`）
- **定義**: メインビューが次に移る先。依頼を送った（`sent`）・やり取りを選んだ（`turn`）・最新へ移る（`newest`）の1つだけを持ち、後の要求が前の要求を置き換える。移り終えたら `none` に戻る
- **注記**: 同じやり取りをもう一度選んでも要求になる。hash の `turn` を書くのは、この要求の store だけ
- **避ける言い方**: スクロールの合図（お伺いのカードへ送る合図は `useInquiryJump`）

### タブの知らせ

- **英語識別子**: `viewNotice`（ポートの型は `ViewNotice`。`src/server/host/core/host.ts`）
- **定義**: ページが隠れているあいだに、会話の画面のタブへホストの機能で出す知らせ。答え待ち・失敗・完了・止めたの4つの事象で上げ、タブが表に戻ったら外す
  （`docs/architecture/adr/0123-cmux-view-notice.md` → 0197）
- **注記**: 知らせるかと事象はページが決め、サーバがホストのポートの任意の操作 `noticeView` で取り次ぐ。文面は事象ごとの固定の語と作業ツリー名だけで、会話の中身を載せない。
  持つホストは cmux だけで、ほかのホストはタブの題の印のまま
- **避ける言い方**: 通知（OS の通知センターと cmux の通知パネルの語と紛れる）

### 知らせの事象

- **英語識別子**: `NoticeEvent`（`src/shared/contract/host.ts`）
- **定義**: タブの知らせを上げる理由の語。`awaiting-answer`・`failed`・`done`・`stopped` の4つ
- **注記**: ページからサーバへ運ぶのはこの語か外す依頼（`clear`）だけで、自由な文字列を運ばない

### 組

- **英語識別子**: `StreamGroup`（組にまとめる純関数は `main-view/domain/` に置く）
- **定義**: 会話の流れで、記録の位置が隣り合う物（済んだフェーズの札・質問の記録・お伺い・失敗の表示・紙）とセリフを1つにまとめたもの。
  物はすぐ後ろのセリフと組み、後ろがセリフでないときだけすぐ前のセリフと組む。組の中の行の間は、組の外より狭い
  （`docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md` 論点 1）
- **注記**: 並びは記録の位置の順のまま変えず、例外は無い。`report` の締めのセリフも記録の順のまま紙の下に置き、紙と組む（`docs/architecture/adr/0069-closing-speech-below-paper.md`）
- **避ける言い方**: ペア（3つ以上をまとめると誤解される）、添え物、グループ（タスクの段の言い換えと紛れる）

### いまの一言

- **英語識別子（予定）**: `liveSpeech`（行の部品に渡す印）
- **定義**: いちばん新しいやり取りが作業中か答え待ちのあいだ、そのやり取りのいちばん新しいセリフ1件。会話の流れでその1件だけを明るくし、
  左下（立ち絵の側）へ向けた尾を付ける。立ち絵が表情で従っているセリフと同じもの
  （`docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md` 論点 4）
- **注記**: すぐ下に全幅の物が続くときは尾を出さない。やり取りが終わると無くなる。雑談の流れには当てない。
  走っている手順を言う「いまの手順の一文」とは別のもの（いまの一言はキャラクターが話した字だけ）
- **注記**: 声の定位置に声が出ているあいだは、その声がいまの一言になる。尾は、いまの一言ではなく「従っているセリフ」に付く
- **注記**: 流れのセリフの行を押して留めているあいだは、留めた行がいまの一言と同じ明るさになり、いまの一言は落ち着いた面に戻る
  （`docs/architecture/adr/0063-character-voice-place-and-bearing.md` 論点 1・3）
- **避ける言い方**: ライブのセリフ、最新の吹き出し（立ち絵は吹き出しを持たない）

### 初回の説明

- **英語識別子（予定）**: `FirstHint`（説明ごとに押したかを端末の好みに持つ）
- **定義**: お伺いやレポートに状態の語（確かめた・確度・記録あり）が初めて出たときだけ、面の下端に出す1行の説明。
  右端の「分かった」を押すと、その説明は次から出ない
  （`docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md` 論点 12）
- **注記**: 消したあとは、印のツールチップと歯車の「初回の説明をもう一度出す」で読み返せる。
  ADR 0055（置き換え先は `docs/architecture/adr/0067-remove-report-ask-and-request.md`）の余白の書き添え（レポートごとに出していた手がかり）を置き換える
- **避ける言い方**: チュートリアル、オンボーディング、ヒント（ツールチップと紛れる）

### 答え直す

- **英語識別子**: `redoAnswer`
- **定義**: いちばん新しいやり取りの、いちばん新しい答えに付ける口。付ける先は答えの投稿の下（広い画面）か、質問の記録のカードの下端（狭い画面）。
  押すと、訂正の補足の下書きが入力欄に入る（送らない）
  （`docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md` 論点 7、`docs/architecture/adr/0109-phone-redo-answer-on-card-foot.md`）
- **注記**: 答えを取り消す操作ではない。届いた答えはそのままで、訂正は補足か新しい依頼として届く
- **避ける言い方**: 取り消す、やり直す（タスクの再試と紛れる）、編集

### 用件へ移る口

- **英語識別子（予定）**: `PendingJump`
- **定義**: 入力欄の上の1行に置く、待っている用件（お伺いの選択肢・お願い）へフォーカスを移す口（「選択肢へ」「お願いへ」）。
  入力欄が空でフォーカスが入力欄にあるときの ↑ も同じ所へ移り、用件の中の Esc で入力欄へ戻る
  （`docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md` 論点 8）
- **注記**: キーの条件（入力欄が空のとき）は口の字に入れず、ツールチップと `aria-description` に置く
- **避ける言い方**: ジャンプボタン、ショートカット
