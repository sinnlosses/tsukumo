# レーンごとの進行は、メインの群とレーンごとのワークプランの記録で表し、ピルのプルダウンで選ぶ（2026-12-13）

ステータス: 一部置き換え（→ 0131・0140・0184）

覆された決定:

- 0131: トリガーの選んだレーンの点と「+n」・一覧の行・「手順」の詳細のレーンごとの図と手元の置き場（論点 4: ピルと「手順」の詳細の形）
- 0140: `nextLaneWorkPlans`・`currentLaneWorkPlans` が `request` でレーンの並びを空にする（論点 1: ワークプランの持ち方）
- 0140: どのレーンの完了でも委譲ゲートが立つ（論点 3: 委譲ゲートと起動の照合）
- 0140: 走っているレーンがあるあいだの `report` の差し戻しと閉じ方の検査で、表にある全部のレーンを数える（論点 6: 片方のレーンが止まる・答え待ちになる）
- 0184: レーンをプルダウンのトリガーで選ぶ（論点 4: ピルと「手順」の詳細の形。レーンをタブに並べ、一覧は「ほか」から開く）

**1つの会話で2つ以上のレーン（ADR 0129）が走るとき、メインのワークプランは1本のまま、レーンを並列の群の要素1つずつ（id はタスク ID）にする。レーンの中のフェーズの進行は、メインのワークプランとは別の記録の種類「レーンのワークプラン」（形は `WorkPlan` と同じ）に持ち、サーバが isolated の `Workflow` の起動の入力から作成して、そのレーンの `phase_result` とワークフロースクリプトの写しだけで進める。`phase_result` がどのレーンのものかは、呼んだ agent の `agent_id` → 実行 → レーンの順に解決し、フェーズの id の形は変えない。画面は、進み具合のピルの頭にレーンを選ぶプルダウンを置き、選んだ1本を今の形で描く。「手順」の詳細はレーンを縦に重ね、中間レポートはレーンごと・フェーズごとに1枚出す。isolated の起動が無い会話では、契約も画面も今のまま動作する。**

モックアップは `docs/history/mockup/lane-progress-2026-12-13/`（`compare.html` の「案D」と「パターン1」）。

この ADR は、ADR 0129「9. 画面と有効化の順」が別の ADR に委ねた、レーンごとの進行の契約と表示を決める。ADR 0081 論点 3 の「同じ依頼でワークフローが2本以上流れたら、新しいものを上に並べ」を、レーンのある依頼に限って覆す。
実装は後続のタスク（契約とサーバの実装・画面の実装・`/next-task` のレーンの手順書・有効化）が行う。この ADR に書く識別子は予定で、用語集（`docs/glossary/work-plan.md`・`docs/glossary/delegation.md`）への登録は、契約とサーバの実装がコードより先に行う。

## 何が困っていたか

今の進行の契約は委譲が1本の前提で、2つの実行が同時に動作すると、どのレーンのフェーズが完了したかを区別できず、片方の返却がもう片方の進行の判定に混ざる。

- ワークプラン（`WorkPlan`）は依頼に1つで、委譲の範囲（`DelegatedRange`）も1つ。フェーズの id は並び全体で重複できず、`tw plan-phases` の id（`impl-1`・`accept`・`retrospect`・`ship`）はタスクをまたいで同じ語なので、2件の並びを1本に並べられない
- `phase_result` の `step` は1本の `phaseIds` で引く。レーン B の `impl-1` はレーン A の `impl-1` に当たり、レーン A のフェーズを誤って完了にするか、`out-of-order` で差し戻す
- `Workflow` の起動の照合（`judgeWorkflowPhaseIds`）は、`args.phaseIds` と今のワークプランの並び全体の一致を求めるので、2本目の起動を拒否する
- ワークフロースクリプトの写しは、どの実行の写しでも1本のワークプランを前へ進める。`report` の閉じ方は1本の残りの数で判定し、まとめ待ちと進みの差し込みの保管は1件だけ
- ピルと「手順」の詳細（手順のボタンが開く全体の詳細。ADR 0070 論点 8・ADR 0081）は1本のワークプランを描く。どの実行の図にも同じ `phaseIds`・範囲・今のフェーズを当て、開いて描くのは最も新しい実行だけ

## 利用者が決めたこと（2026-12-13）

次の項は蒸し返さない。

- 画面の形は案D「プルダウンで選ぶレーン」。利用者の答えは「C の方向性に近いが、横に並べるのではなくプルダウンで選べるように。手順の詳細では縦に並んでいるほうが見やすいので縦に並べる」。比べた案 A・B・C は採らない
- 中間レポートはタスクごとに分け、フェーズごとに1枚出す（パターン1）。1枚に並べる形（パターン2）は採らない

## 前提の裏取り

| 前提                                                        | 確かめた場所                                                                                                                                   | 結果                                                                                                                                                                |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ワークプランと委譲の範囲は依頼に1つ                         | `src/shared/session/work-plan.ts` の `WorkPlan`・`DelegatedRange`、`src/server/work-plan/core/work-plan-review.ts` の `WorkPlanReview`         | 受け付けたワークプランを1つだけ保持し、範囲は `none`・`pending`・`range` の1値                                                                                      |
| フェーズの id は並び全体で重複しない                        | `src/shared/session/work-plan-phase-id.ts`、tsukumo-plugins の `core/taskfile.py`（id の定数）                                                 | 重複は `malformed`。script 流の id はタスクをまたいで同じ語                                                                                                         |
| `phase_result` の呼び手をサーバが知る手段は `agent_id` だけ | `src/server/session-driver/adapter/sdk/sdk-pre-tool-use-hook.ts`、`src/server/work-plan/core/phase-result-tool.ts` の `judgePhaseResultCaller` | MCP の handler は呼び手を知らない。`PreToolUse` の入力の `agent_id` で委譲先かを判別し、`step` の補いもここで行う                                                   |
| ワークフロースクリプトの写しは実行と agent の組を運ぶ       | `src/shared/session/workflow-step.ts`、`src/server/session-driver/core/message/sdk-background-message.ts`                                      | `workflow-progress` は実行の `taskId` と、agent ごとの `agentId`・`phaseTitle` を持つ。`WorkPlanReview` は `agentId → phaseTitle` だけを残し、`taskId` を捨てている |
| 起動の入力と SDK の `task_id` を結べる                      | `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts` の `SDKTaskStartedMessage`                                                              | `task_started` は `tool_use_id` と `run_id` を持つ。どちらも省略可能な欄なので、tsukumo の SDK の版で `tool_use_id` が入ることを有効化の実機の確認で確かめる        |
| イベントと記録の種類は網羅の表で縛られている                | `src/shared/session/session-event-kind.ts`、`src/server/session/core/event/event-judgement.ts`、`src/shared/session/session-advance.ts`        | 種類を足すと、型検査が全部の表に判断を求める                                                                                                                        |
| `work-plan` の記録の読み手は広く分散している                | `rg 'kind (===\|!==) "work-plan"\|isWorkPlanRecord\(\|RecordOf<"work-plan">\|kind: "work-plan" \}>' src`                                       | 13 ファイル 23 か所（中間レポート・所要・目安の残り・タブの題・ADR 0104 の委譲ありの集計ほか）                                                                      |
| 返却は最後のフェーズを閉じない                              | `src/shared/session/work-plan-fold.ts` の `returnedByReturn`                                                                                   | レーンの並びの最後は `ship` なので、返却だけでは全部済みにならない                                                                                                  |
| 委譲ゲートは会話に1つの真偽で、メインの呼び出しだけを拒む   | `work-plan-review.ts`、`src/server/work-plan/core/work-plan-gate.ts` の `judgeToolAgainstGate`                                                 | どの返却でも立ち、受け付けた `work_plan` 1回で下りる。サブエージェントの中の呼び出しは拒まない                                                                      |
| 実装役の終わりの関門は委譲の範囲を使う                      | `work-plan-gate.ts` の `judgeImplementerStop`、tsukumo-plugins の `tw/tw_edit.py` の `cmd_plan_phases`（`widen_range`）                        | 範囲は tw が決め、実装からレビュー・振り返りまで広げる。再開（`--through`・`args.from`）では今の位置が先頭でない                                                    |
| 中間レポートはワークプランの前後の差から作る                | `src/shared/session/work-plan-shift.ts` の `phaseShiftOf`、`src/browser/domain/main-view/main-view-entry.ts`                                   | まとめが空なら出さない。まとめ待ちを埋めるのはメインの次の `work_plan` の `phaseSummary` だけ                                                                       |
| 進みの差し込みの保管は最新1通                               | `src/server/session-driver/core/progress-nudge.ts`                                                                                             | 近い時刻に2本が進むと片方が消える                                                                                                                                   |
| 実行の追跡は複数を保持できる                                | `src/shared/session/workflow-run.ts` の `WorkflowRun`                                                                                          | 実行の配列を持てる。混ざるのは実行をワークプランへ当てる側                                                                                                          |
| 常設の規約に余白が無い                                      | `scripts/dev/lib/addition-budget.ts` の `SYSTEM_PROMPT_TOTAL_LIMIT`、`node scripts/dev/addition-margin.ts`                                     | 2026-12-13 の時点で合計が上限を上回る（残りが負）                                                                                                                   |

## 決めたこと

### 論点 1: ワークプランの持ち方

**採る: メインのワークプランは1本のまま、レーンを並列の群の要素1つずつにする。レーンの中のフェーズは、別の記録の種類「レーンのワークプラン」に持つ。**

- メインのワークプランは、レーンの組の並列の群だけの並び。要素の id はタスク ID、名前はタスクの題。並びは `tw plan-phases` が組で出力し、メインは id を作らない（ADR 0079）。委譲の範囲を持たず、群の要素は `phase_result` でなくメインの `work_plan` の `finishedInGroup` で進む。範囲が無いので `speak` の `phase` の検査（`judgePhaseMention`）は掛からない
- レーンのワークプランは、形が `WorkPlan` と同じで、鍵がレーン（タスク ID と実行の `task_id`）。サーバが isolated の `Workflow` の起動を受け付けたときに作成し、そのレーンの `phase_result` と、実行の一致するワークフロースクリプトの写しだけで進める。進め方は今の `nextWorkPlan` を流用する
- 作成の元は、起動の `args.workPlan` に載せた `tw plan-phases <タスク ID>` の JSON そのもの（`args.phaseIds` は今どおり同じ JSON の `phases`）。サーバは `work_plan` と同じ解析（`parseWorkPlanCall`・`workPlanSchema`）を通す。`args.phaseIds` だけから作らないのは、レーンの中でも `judgeImplementerStop` が委譲の範囲を使い、再開では今の位置が先頭でないため。範囲と位置を tsukumo が導くと、tw の範囲の規則（`widen_range`）を2か所で持つことになる
- レーンのワークプランの記録も、ADR 0104 論点 3 の「委譲あり」に数える

データの形（識別子は予定）。型と畳みの関数:

```ts
type LaneTaskId = string & { readonly __brand: "LaneTaskId" }
type Lane = { readonly taskId: LaneTaskId; readonly run: TaskId }
type LaneWorkPlan = { readonly lane: Lane; readonly plan: PlannedWorkPlan }

nextLaneWorkPlans(lanes, event): readonly LaneWorkPlan[]
currentLaneWorkPlans(records): readonly LaneWorkPlan[]
laneOfRun(lanes, run): LaneWorkPlan | undefined
```

`laneOfRun` は、呼び手がレーンとその並びの両方を使うので、`Lane` でなく `LaneWorkPlan` を返す（実装で改めた）。

`SessionEvent` に足す2種類と、`SessionRecord` に足す1種類:

```ts
| { kind: "lane-started"; lane: Lane; plan: WorkPlan }
| { kind: "lane-returned"; lane: Lane; handback: DelegateReturn }

| ({ kind: "lane-work-plan"; lane: Lane; time: RecordTime } & WorkPlan)
```

- `LaneTaskId` は tw のタスク ID で、SDK のバックグラウンドタスクの `TaskId` と混ぜないための別の型。`Lane.run` は `task_started` の `task_id`（`WorkflowRun.taskId` と同じ値）
- 今の `workflow-started` に `toolUseId?: ToolUseId`（`task_started` の `tool_use_id`）を足す。`workflow-progress` は今の形のままで、行き先は `progress.taskId` で決める
- 畳みの関数は shared に置き、サーバとブラウザが同じ関数を使う。`nextLaneWorkPlans` は `lane-started` で足し、`lane-returned` と実行の一致する `workflow-progress` で進め、`request` で空にする。`currentLaneWorkPlans` は記録から畳み、並びはレーンの開始の順

状態の持ち主:

| 状態                       | 持ち主                                                                  | 注記                                                                                                   |
| -------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| レーンの集合・順・題       | メインのワークプランの並列の群                                          | `tw plan-phases` が組で出力する                                                                        |
| レーンの中のフェーズの位置 | `lane-work-plan` の記録（サーバでは `WorkPlanReview` の中のレーンの表） | 進めるのは `lane-returned` と、実行の一致する `workflow-progress` だけ                                 |
| agent → 実行               | `WorkPlanReview` の表を `agentId → { run, phaseTitle }` に広げる        | 今の表が捨てている `taskId` を残す                                                                     |
| 起動 → 実行                | `WorkPlanReview` の保管 `toolUseId → { taskId, plan }`                  | isolated の起動を通したときに保管し、同じ `toolUseId` の `workflow-started` で `lane-started` に変える |
| 実行の終わり               | 今のまま（サーバは `workflowTasks`、ブラウザは `WorkflowRun.ended`）    | 足さない                                                                                               |
| 選んだレーン               | ブラウザの部品の状態                                                    | 記録に持たない                                                                                         |

行き先は1つの関数（`laneOfRun`）で決め、サーバの `WorkPlanReview` と shared の `session-advance` の両方が使う。

- `phase_result`: 呼んだ agent の実行がレーンなら、そのレーンのワークプランで `step` を引き、`lane-returned` を出す。レーンでなければ今の経路（メインのワークプランで引き、`delegate-returned`）
- `workflow-progress`: `progress.taskId` がレーンの実行なら、そのレーンだけを進め、メインのワークプランには通さない。今はメインの `phaseIds` にレーンのフェーズの id が無いので結果として動かないが、偶然に頼らず行き先の判定で外す

### 論点 2: `phase_result` がどのレーンかを解く鍵

**採る: 呼んだ agent の `agent_id` → 実行 → レーンの順に解決する。`step` は今の id のまま、レーンのワークプランの並びの中で引く。`tw plan-phases` の id の形は変えない。**

- agent → 実行は、ワークフロースクリプトの写しの `taskId` と `agentId` の組から引く
- 実行 → レーンは、起動の入力の `args.taskId` から引く。tsukumo は tw の登録簿を読まない。ツールの入力という契約から受け取ることで、ADR 0129「9.」の前提（実行の ID からタスク ID を解決できる）を満たす
- 解けないとき（写しが未着で `agent_id` が未知）は、レーンの実行が走っているあいだは推測で当てず、`phase_result` を差し戻して同じ入力で1回打ち直させる。ADR 0079 論点 3 の 2（呼んだ agent の段をワークフロースクリプトの写しから引く）と同じく、呼び出しより前にその agent の写しが届くことを前提にする
- レーンの実行が走っていないときは今の経路のまま
- `step` を省略した呼び出しの補い（`judgePhaseResultCaller`）も、その agent のレーンのワークプランの `phaseIds` で行う

### 論点 3: 委譲ゲートと起動の照合

**採る: 委譲ゲートは会話に1つの真偽のまま。どのレーンの完了でも立ち、`work_plan` 1回で下りる。**

- ゲートが拒むのはメインの道具だけで、レーンの agent（`agent_id` のある呼び出し）は止めない。片方の返却で立ったゲートは、もう片方のレーンの進行を止めない
- 返却の注記の行と拒否文に、どのレーンの返却かを示すタスク ID を添える
- isolated の起動（`args.isolated` が真）の照合（`judgeWorkflowPhaseIds`）は、メインのワークプランの並び全体との一致を求めず、次の4つを確かめる。違えば今の拒否文と同じ形で「`tw plan-phases` の JSON をそのまま `workPlan` に、その `phases` を `phaseIds` に」と返す
  1. メインのワークプランの並列の群に、id が `args.taskId` の要素がある
  2. `args.phaseIds` に `impl-` の id がある
  3. 同じタスクの実行が走っていない
  4. `args.workPlan` が `work_plan` と同じ検査を通り、その id の並びが `args.phaseIds` と一致する
- isolated でない起動は今の照合のまま
- 実装役の終わりの関門（`judgeImplementerStop`）は、その agent のレーンのワークプランで判定する

### 論点 4: ピルと「手順」の詳細の形

**採る: 案D（利用者の決定）。ピルの頭にレーンを選ぶプルダウンを置き、選んだ1本を今の形で描く。「手順」の詳細はレーンを縦に重ねる。**

- ピル: 状態の印の右にプルダウンのトリガー（選んだレーンの状態の点・タスク ID・ほかのレーンの数のバッジ「+n」・山形）。「+n」は、ほかのレーンのうち最も注意の要る状態の色と形で描く（止まったレーンがあれば止めたの色と形）。トリガーの右は、選んだレーン1本の今の形（見出し＝今のフェーズの名前・いまの手順の一文と秒・位置・目安の残り・下線）。状態の印は会話の状態（答え待ちなど）のまま
- 選ぶ前の既定は、最も新しく手順が始まったレーンに追随する（今の一文の源の選び方 `pickWorkSource` と同じ考え方）。利用者が選んだら、そのレーンが決着するまで選択を保つ
- 一覧: 行はレーンごとに、状態の点・タスク ID・題・今のフェーズの名前・位置。選んだ行に印を付ける。広い画面はトリガーの下に重なる一覧、狭い画面は下から上がるボトムシート（今の Menu の出し方）
- 「手順」の詳細: レーンを開始の順（古いほうが上）に縦に重ねる。レーンごとに見出し（状態・タスク ID・題・経過）と、ADR 0081 の図（そのレーンのワークプランの `phaseIds`・範囲・今のフェーズで描く）。下に、選んだエージェントの手元を1つ置く。詳細の頭にプルダウンは置かない。決着したレーンを見出し1行に畳むのは、ADR 0081 論点 3 の畳み方を引き継ぐ
- 狭い画面（760px 以下）: 頭の1行に、トリガー（タスク ID・「+n」・山形）・今のフェーズの名前（切り詰め）・位置・≡。手順のボトムシートは、レーンを縦に重ねたフェーズの一覧（図は出さない。ADR 0081 の狭い画面の決定のまま）
- タブの題（ADR 0070 論点 10）: ピルに出ているレーンのタスク ID・位置・今のフェーズの名前
- ADR 0070 の区間・位置・目安の残りの決定は、選んだレーンのワークプランにそのまま当てはめる。レーンがあるときだけトリガーが加わるので、ADR 0070 は変えない
- モックアップ: `d-run.png`・`d-menu.png`・`d-board.png`・`d-stop.png`・`d-run-390.png`・`d-menu-390.png`・`d-board-390.png`

### 論点 5: 2つのレーンから交互に届く通知

**採る: 中間レポートはレーンごと・フェーズごとに1枚（利用者の決定）。進みの差し込みは、保管をレーンごとの最新1通にし、1回の差し込みにまとめる。**

- 中間レポートは、同じレーンの `lane-work-plan` の記録の前後の差に、今の `phaseShiftOf` を通して作る。見出しの頭にタスク ID を置き、左の縁の線（群の中の順で実線・点線。新しい色は足さない）で2本を見分ける。時刻の順に流れへ追加する。モックアップは `r1-run.png`・`r1-run-390.png`
- まとめ待ちはレーンのワークプランごとに持つ。埋める手段は加えない（メインの `work_plan` はレーンのフェーズを指さない）。まとめの無いフェーズは中間レポートを出さず、ピルのフェーズの詳細と「手順」の詳細にだけ出る
- 進みの差し込み（`progress-nudge.ts`）は、保管をレーンごとの最新1通にし、1回の差し込みにまとめる。行ごとにタスク ID を添える
- セリフは差し込み1回に `speak` 1回（今の間合いのまま）。2本の進みは1回の差し込みにまとまるので、セリフも1回

### 論点 6: 片方のレーンが止まる・答え待ちになる

**採る: レーンの決着はマージか解放。走っているレーンがあるあいだの `report` は差し戻し、閉じ方は全レーンがマージ済みなら `finished`、1つでも止めたら `stopped`。**

レーンの状態は記録に持たず、レーンのワークプランの位置・実行の終わり・メインの群の `finishedInGroup` から導く（`laneStatusOf`。予定）。`report` の検査もこの表から読む。

| 条件                                                                                                | 状態             |
| --------------------------------------------------------------------------------------------------- | ---------------- |
| 実行の終わりの通知が未着                                                                            | 走っている       |
| 実行が終わり、レーンの今のフェーズが最後（`ship`）                                                  | マージ待ち       |
| マージ待ちで、メインの群の `finishedInGroup` にある、または `finished` の `report` でメインが閉じた | 済んだ（マージ） |
| 実行が終わり、`ship` の手前                                                                         | 止めた           |

- メインは `tw flow-result` で止めたレーンを解放したあと、群の `finishedInGroup` にそのレーンを入れる。最後に決着したレーンは、今の決まりどおり `report` の `workPlanClosing` で閉じる
- マージ待ちのままマージに失敗して解放したレーンは、群の `finishedInGroup` に入れず、`report` を `stopped` で閉じる（入れると表で「済んだ」になる）。このレーンは、依頼を閉じるまで表の上ではマージ待ちのまま出る
- 止めた形を示す欄は `WorkPlan` に足さない。止めたかどうかは実行の終わりと位置から導けるので、2つ目の真偽を同期させない
- 残りの数はメインのワークプラン（群）で数え、レーンのワークプランは数えない
- 答え待ち: 聞けるのはメインだけ（`ask-guard`）。ピルの状態の印は会話の状態、レーンの印はレーンごとの状態
- ADR 0104 の集計では、`stopped` の依頼を今どおり外す

### 論点 7: 後方互換と移行の順

**採る: レーンの存在で切り替える。isolated の `Workflow` の起動が無ければ、サーバも画面も今の経路のまま。**

- isolated の起動が無ければ `lane-started` が出ず、`lane-work-plan` の記録は1件も増えない。今の `work-plan` の読み手は新しい種類を読まないので、レーンが無いときの動作は型の上で変わらない
- 順は、契約とサーバの実装（shared とサーバ）→ 画面の実装 → tsukumo-plugins（`tw plan-phases` の組の並び・`task-flow` の `isolated`・`/next-task` の手順書）→ 有効化。どれを先に入れても、`lanes` が 1 のあいだは動作が変わらない
- `work_plan`・`phase_result` の今の呼び方は変えない。足すのは `Workflow` の起動の `args.workPlan` だけで、isolated の起動にだけ要る

### 論点 8: モデルに渡す文面

**採る: 常設の `WORK_PLAN_PROMPT` には足さない（増分 0）。**

- レーンの手順は、`/next-task` の手順書と `tw plan-phases` の出力に配置する
- ツールの説明（`SYSTEM_PROMPT_TOTAL_LIMIT` の対象外）は、`phase_result` の `step` と `work_plan` の `phases` の説明に、それぞれ 80 字以内を足す
- 差し戻しの文は4本（isolated の起動の照合・`phase_result` の打ち直し・走っているレーンがあるときの `report`・止めたレーンがあるのに `finished` で閉じた `report`）。4本目は論点 6 の閉じ方を守る検査で、実装で数に加えた。返却の注記の行と進みの差し込みの行には、タスク ID を添える
- 常設の規約は既に `SYSTEM_PROMPT_TOTAL_LIMIT` を超えており、縮める作業はこの ADR の外で扱う

## 採らなかった案

- **`work-plan` の記録とイベントに `lane?` の欄を足す**（論点 1 のデータの形）: 種類は増えないが、今の `work-plan` の読み手（13 ファイル 23 か所）全部に「`lane` の無いものだけ」の絞り込みが要る。1か所の見落としで、レーンのフェーズがメインのワークプランに黙って混ざる（この ADR が解く不具合と同じ形）。別の種類にすれば、網羅の表が型検査で漏れを止める
- **1本の並びに委譲の範囲を複数持つ**（論点 1）: `WorkPlan`・`DelegatedRange`・`workPlanShape`・`settleDelegatedRange`・プログレスバーの位置・番号付け・区間・閉じ方の全部が形を変え、並行でないときの経路まで変わる。id の重複を避けるため、tw の id に名前空間も要る
- **メインが `work_plan` に `lane` の欄を付けてレーンごとに呼ぶ**（論点 1）: モデルに2本の並びの維持を任せ、返却ごとの位置の申告がレーンの数だけ増える。常設の文面に規約が要り、上限を超えている
- **tw が id に名前空間を付ける（`T-xxx:impl-1`）**（論点 2）: フェーズの題・図の列・依頼文が長くなり、並行でないときと id の形が分かれる
- **`phase_result` に `lane` の欄を足し、委譲先が渡す**（論点 2）: 渡し間違いを検出できない
- **レーンごとの委譲ゲート**（論点 3）: ゲートはレーンの agent を止めないので、1つのゲートでも片方の返却がもう片方の進行を止めない。下ろす単位を分けると、どの返却を受け取ったかを `work_plan` で申告する欄が要る
- **案A ピルをレーンごとの行にする**（論点 4）: 390 幅で頭が 22px 伸び、今のフェーズの名前が切れる
- **案B 1行のピルとレーン×フェーズの表**（論点 4）: 表のセルに差し戻しと同じ列の複数のエージェントが入らず、閉じた形で今のフェーズの名前が出ない
- **案C レーンのバッジを横に並べて切り替える**（論点 4）: 利用者がプルダウンを選んだ
- **中間レポートを1枚に並べる（パターン2）**（論点 5）: 既存のカードを書き換えて流れの末尾へ動かす仕組みが要り、レーンをまたいだ前後が読めない。利用者が採らなかった
- **進みの差し込みの保管を最新1通のままにする**（論点 5）: 近い時刻に2本が進むと片方が消える
- **片方が止まった時点で `stopped` の `report` を許す**（論点 6）: 走っているレーンが依頼の外で返り、`request` で実行の追跡（`workflowTasks`）が空になるので、ゲートと注記が働かない
- **tsukumo の設定に表示の切り替えを置く**（論点 7）: `lanes` は tw の設定で、tsukumo の本体が tw の設定を読むことになる（ADR 0129「9.」の「契約から受け取る」に反する）
- **`WORK_PLAN_PROMPT` にレーンの段落を足す**（論点 8）: 常設の規約が上限を超えている

## この ADR が改めるもの

- ADR 0081 論点 3 の「同じ依頼でワークフローが2本以上流れたら、新しいものを上に並べ」: レーンのある依頼では、レーンの開始の順（古いほうが上）に並べる（モックアップ `d-board.png` の並び）。レーンの無い依頼で直列に流れた複数本は今のまま
- ADR 0129「未決」の最初の項を、この ADR への参照に書き換える。ADR 0129 の「決めたこと」は覆さない
- ADR 0070 は変えない（論点 4）

## モックアップと違う点

- 中間レポートの見出しの番号: モックアップは通し番号（「`T-xxx` · 1/6 索引の形を決める」）だが、今の中間レポートの見出しの付け方（`phaseLabel` の群の番号つきの名前）のまま、頭にタスク ID を足す

## 未決

- 続きから復元したとき、レーンのワークプランを戻せるか。戻せなければメインの群だけが戻る。戻すなら、復元の時刻の写し替え（`restored-event.ts` の `mapRecordTimes`。網羅の形でない）に `lane-work-plan` を加える
- `phase_result` を打ち直しても実行を解決できないときの扱い
- マージに失敗して解放したレーンを、依頼を閉じる前からマージ待ちと区別して出すか。出すなら `laneStatusOf` が読む事実（解放の記録）を決める
- `task_started` の `tool_use_id` が tsukumo の SDK の版で入るか。有効化の実機の確認で確かめ、入らなければ起動と実行を結ぶ手段を決め直す
- レーンが3つ以上のときの「+n」・縁の線・「手順」の詳細の高さ（ADR 0081 論点 7 の上限）。`lanes` を 3 以上にする条件（ADR 0129 の未決）と一緒に決める
- 着手の流れが pstack のタスクをレーンに入れるときの表示。ADR 0129 の未決が決まってから決める
