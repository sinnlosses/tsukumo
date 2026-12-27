# 用語集: 委譲

ステータス: **正典**。入口は `docs/glossary.md`（用語集の方針と、子のファイルの一覧）。

責務: サブエージェントへの委譲の用語（委譲の返却・`phase_result` ツール・飛ばしたフェーズ・委譲先のフェーズの範囲・委譲ゲート・進みの差し込み・レーン）を持つ。
読む時: 委譲とその返却・プログレスバーの動かし方を指す語の表記に迷ったとき。
直す時: この範囲の用語を足す・識別子を変えるとき（用語はこの子に足し、親には足さない）。

## 会話の駆動

### 委譲の返却

- **英語識別子**: `DelegateReturn`（**`phase_result` ツール**の結果を読んだ形。`skipped` は `phase-skipped`）、`delegate-returned`（`phase_result` がプログレスバーを動かしたときの内部のイベント）、`delegate-handed-back`（`SubagentHandback` が届いた事実を運ぶ、サーバの中だけのイベント）
- **定義**: バックグラウンドで委譲したサブエージェントがメインへ返す報告。委譲先が `phase_result` でフェーズの結果を返し、`SubagentHandback` の本文は読まない。
  `phase` に当たるプログレスバーのフェーズが今のフェーズの集合に入っているときだけ、そのフェーズを済ませる（一足飛び・もう済んだフェーズ・範囲の無い依頼・`count` が宣言した**委譲先のフェーズの範囲**のフェーズの数と違う呼び出しではプログレスバーは動かない）
- **注記**: 規則の正典は `docs/architecture/workflow-contract/port-and-return.md`「委譲の返却」（メインを縛る注記の文面は `docs/architecture/display/work-plan-host-rule.md`「委譲の返却の注記」）で、フェーズの依頼文は参照するだけ
  （`docs/architecture/adr/0024-no-skill-dependency.md`）。
  ワークプランを渡した仕事の依頼では、返却が届いたらメインが `work_plan` を呼ぶまで作業のツールを拒む委譲ゲートが立つ。
  委譲先が途中で `SendMessage({ to: "main" })` で送る1行は吹き出しの材料で、プログレスバーを動かさない
  （`docs/architecture/display.md`「ワークプラン」）
- **避ける言い方**: 委譲の通知（途中で送る1行と紛れる）、進捗報告・状況報告（`report` と紛れる）

### phase_result ツール

- **英語識別子**: `phase_result`（ツール名そのもの）、`PhaseResult`（引数を読んだ形）、`phase-result-called`（委譲先の呼び出しを運ぶサーバの中だけのイベント）
- **定義**: `speak` と同じプロセス内の MCP サーバで提供するツール。委譲先がフェーズごとに1回呼び、フェーズの結果を返す構造化した返却。
  引数は `phase`（委譲先のフェーズの番号）・`count`（委譲先のフェーズの数）・`outcome`（`finished`・`skipped`・`stopped`）・`reason`（`stopped` のときだけ）・`summary`（`finished` のときだけ。任意）。
  受け付けた呼び出しは、委譲先のフェーズの範囲の中の `phase` に当たるプログレスバーのフェーズが今のフェーズの集合に入っているときだけプログレスバーを動かす
- **注記**: `summary` を持たない返却は要約が空（**まとめ待ちのフェーズ**）。引数とプログレスバーの動かし方の正典は `docs/architecture/workflow-contract/skill-sequence.md`「スキルの契約」、まとめ待ちの扱いは `docs/architecture/display/work-plan-host-rule.md`「まとめ待ちのフェーズ」
- **避ける言い方**: 返却ツール（`SubagentHandback` と紛れる）、結果報告（`report` と紛れる）

### 飛ばしたフェーズ

- **英語識別子**: `skippedPhases`（`work_plan` の引数と `work-plan` の記録の欄。飛ばしたフェーズの名前の配列）、`phase-skipped`（`skipped` の **`phase_result` ツール**の結果を読んだ `DelegateReturn`）
- **定義**: 近道・`loopable` などで要らなかったフェーズ。プログレスバーでは済んだフェーズに数え、飛ばした印を持ち、済んだフェーズと見分けて描く。
  メインで走るフェーズは `work_plan` の `skippedPhases`、委譲先で走るフェーズは `phase_result` の `skipped` で印が付く
- **注記**: 印の付け方の正典は `docs/architecture/workflow-contract/skill-sequence.md`「スキルの契約」の「飛ばしたフェーズの印の決まり」、差し戻しの判定は `docs/architecture/display/work-plan-host-rule.md`「飛ばしたフェーズの印の差し戻し」。
  描き方は `docs/architecture/display.md`「ワークプラン」
- **避ける言い方**: スキップしたフェーズ（言い方を揃える）、省いたフェーズ（並びから消したフェーズと紛れる）

### 委譲先のフェーズの範囲

- **英語識別子**: `delegatedRange`（`work_plan` の引数。`first` と `count`）
- **定義**: **ワークプラン**のうち、委譲先のフェーズ1〜`N` に1つずつ当たるプログレスバーのフェーズの範囲。`first` は委譲先のフェーズ1に当たる位置
  （平らにした並びで0始まり）、`count` はフェーズの数。委譲先のフェーズ `n` は `first + n - 1` のプログレスバーのフェーズに当たる
- **`pending`**: 計画を委譲先に依頼する最初の呼び出しで、`count` を省いた `{ first }`。フェーズの数が未定のあいだ範囲の先頭から後ろのフェーズは番号を持たず、
  範囲は下線の区間1つのまま番号を持たず、委譲先の返却では動かない。返却を受けたあとの `work_plan` では、tsukumo が `phase_result` の `count` で `pending` を範囲に確定する
- **フェーズの番号**: 範囲の前後と範囲で**フェーズのグループ**（前・本・後）に分かれ、グループごとに1から数える
- **注記**: 範囲の前後にはメインのフェーズ（計画・レビューなど）を置いてよい。範囲の端をまたぐ**並列のフェーズ**は差し戻す。
  同じ依頼で最後に受けた**委譲の返却**の `N` は、書いた `count` が違っても差し戻さず `count` として確定する（`docs/architecture/workflow-contract/port-and-return.md`「委譲の返却」）
- **避ける言い方**: 委譲区間、サブタスクのフェーズ（タスクと紛れる）

### 委譲ゲート

- **英語識別子**: `judgeToolAgainstGate`（ツールを通すか拒むかの判定）、`CallReview.gateRaised`（印）
- **定義**: 委譲の返却が届いてからメインが `work_plan` を呼ぶまでのあいだ、メインの作業のツールを拒む仕掛け。
  `report` の関所（`ReportGate`）とは別物
- **注記**: 立つ・下りる条件と通すツールの正典は `docs/architecture/display/work-plan-host-rule.md`「委譲ゲート」
- **避ける言い方**: 関門（旧称。`report` の関所と紛れる）、ロック、ブロック（`report` の関所と紛れる）

### ワークプラン前の編集の門

- **英語識別子**: `judgeEditAgainstMissingPlan`（拒むか通すかの判定）、`CallReview.planMissing`（受け付け済みのワークプランが無いあいだ真）
- **定義**: その依頼で最初の `work_plan` を受け付けるまでのあいだ、仕事のメインの `Edit`・`Write` を拒む仕掛け。委譲ゲートの印とは別
- **注記**: 条件と通すものの正典は `docs/architecture/display/work-plan-host-rule.md`「ワークプラン前の編集の門」
- **避ける言い方**: 関門、ロック、ブロック（委譲ゲートと同じ理由）

### 進みの差し込み

- **英語識別子**: `ProgressNudge`（差し込むかを決める部品。`src/server/session-driver/core/progress-nudge.ts`）、
  ラッパーは `<tsukumo-progress>`、委譲先の進みの1行を運ぶイベントは `delegate-progress`、フェーズの切れ目の契機は `delegate-returned`、差し込んだ事実は `progress-nudged`
- **定義**: 委譲中に、最後に描いたセリフから黙りの間（既定5分。歯車で変えられ、「しない」もある）が経ち、そのあとに委譲先の進みの要約（SDK の `task_progress` の `summary`）が
  届いていたとき、tsukumo が最新の要約を1通だけ `<tsukumo-progress>` で包んでメインへ送ること。メインは `speak` 1回で
  画面が表示済みの内容を反復せずに利用者の助けになること（次に来る結果の見込みなど）へ言い直し、`report` も本文も書かずに終える。この見分け方は常設の規約ではなくラッパーの先頭の1行が言う。
  バックグラウンドの `Bash` だけを待っている（バックグラウンドのサブエージェントがいない）ときは、要約が無くても最後のセリフから黙りの間で、
  待っている件数だけ（「バックグラウンドの Bash を n 件待っている」。コマンドの文字列・出力は入れない）を同じラッパーで送る。
  これとは別に、委譲先が `phase_result` で帯を動かしたとき（`delegate-returned` の `phase-done`・`phase-skipped`。`stopped` は除く）は、
  黙りの間を待たず、済んだフェーズと帯の今の位置を同じラッパーで送る（委譲しているあいだに進んでも最新の1通。レーンはレーンごとの最新の1通を1回にまとめ、行ごとにタスク ID を添える）
- **注記**: 差し込みで始まったターンの行には、トークン消費の記録の `progressNudge`（`spoke`＝差し込み後に `speak` が出た・`silent`＝出なかった）が付く。黙りの間で差し込むかは委譲中か（バックグラウンドのサブエージェントか `Bash` がいるか）・セリフからの経過・新しい要約の有無（バックグラウンドの `Bash` だけの待ちでは問わない）だけで決め、要約の文面は見ない。フェーズの切れ目は `delegate-returned` の種類だけで決め、`phase-done` の `summary` は差し込む文面にだけ入れる。差し込みは利用者の発言ではないので、
  依頼にも**補足メッセージ**にも数えず、画面・組み直し・セッションの要約に出ない。要約は委譲先の会話から作られた字で、
  差し込む文面の外（記録・ログ・ブラウザ）へ写さない（`docs/architecture/display.md`「出力の分離（セリフと詳細）」）
- **避ける言い方**: 催促（Claude Code が差し込む催促・雑談の話題を振る文面と紛れる）、進捗通知（委譲先が `SendMessage` で送る1行と紛れる）

### レーン

- **英語識別子**: `Lane`（タスクと実行の組。タスクは `taskId`、実行は `run`）、`LaneTaskId`（レーンのタスクの ID の型。SDK のバックグラウンドタスクの `TaskId` と混ぜない）、
  `lane-started`（isolated の `Workflow` の起動が走り出し、**レーンのワークプラン**を作ったイベント）、`lane-returned`（委譲先の `phase_result` がレーンのワークプランを動かしたイベント）、
  `lane-speech`（レーンの委譲先の `speak` のイベント。レーン・文・表情を運ぶ）、`latestSpeech`（`WorkflowRun` の欄。レーンの委譲先が最後に言った1件）、
  `laneStatusOf`（レーンのワークプランの位置・実行の終わり・メインの並列のフェーズの済んだ名前から導くレーンの状態）、
  `LaneStatus`（レーンの状態の型。`running`・`awaiting-merge`・`merged`・`stopped`）
- **定義**: 1つの会話の中で並行に進めるタスク1件と、それに割り当てた作業ツリーとワークフロースクリプトの実行の組。
  tsukumo はタスクの ID を tw の登録簿から読まず、isolated の `Workflow` の起動の入力（`args.taskId`）から受け取る
  （`docs/architecture/adr/0129-parallel-lanes-in-one-conversation.md`「1. レーン」）
- **注記**: `phase_result` の行き先は、呼んだ agent の `agent_id` → 実行 → レーンの順に解く。写しが未着で agent が解けないときは、レーンの実行が走っているあいだだけ agent ごとに1回差し戻す。
  レーンの返却は、メインのワークプランの返却の数・まとめ・飛ばした印を動かさない（`docs/architecture/adr/0130-lane-progress-contract-and-pill-dropdown.md` 論点 1・2）。
  レーンの委譲先の `speak` も同じ順にレーンへ解き、メインの吹き出しには出さない（`docs/architecture/adr/0178-lane-speech-origin.md`）
- **避ける言い方**: 並列の実行（**並列のフェーズ**と紛れる）、トラック

### レーンの席

- **英語識別子**: `LaneSeat`（タスクの ID と番号の組）、`laneSeats`（`SessionState` の欄）、`seatStartedLane`（走り出したレーンに番号を割り当てる）、
  `SeatedLane`・`seatedLanesOf`（走っているかマージ待ちのレーンを、番号の順に表示用の値にする）
- **定義**: 並行して走るレーンを見分ける番号。走り出したときに空いている最小の番号を取り、決着するまで変えない
- **注記**: キャラビューにアイテムを置く「席」（`docs/glossary/character.md`「席」）とは別の語
- **避ける言い方**: レーン番号
