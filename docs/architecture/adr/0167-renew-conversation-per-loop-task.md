# 無人の `/loop` は、1件を終えるごとに `/clear` で会話を更新し、同じ依頼文を送り直す（2026-12-22）

ステータス: 採用

**無人の `/loop` のターンが `task.outcome: finished` の `report` で終了したら、tsukumo の server が同じプロセスへ `/clear` を送信し、会話が消えた合図（`conversation-cleared`）のあとに、記録にある利用者の依頼文をそのまま送り直す。無人の `/loop` かどうかは、`ScheduleWakeup` の `prompt` が最後の依頼文と一致すること、`report` が `finished` であること、予約が残っていること、利用者がそのあとに発言していないことから、`SessionState` だけで判定する。条件が1つでも欠けたら会話を更新しない。更新した会話の先頭には、そのループで終えた会話の一覧を記録として1件置く。**

変えないもの: 利用者と話している会話は更新しない。claude の自動の圧縮の閾値は変えない。委譲先の圧縮はこの ADR の対象外。スキルの名前と `/loop` という語は tsukumo のコードに書かない。契約の MCP ツールは増やさない。

## 何が困っていたか

- 無人の `/loop` は1つの会話でタスクを続けて進めるので、main へ送ったタスクの経緯がメインの文脈に残り続ける。直近14日の使用量の集計（`tsukumo:token-usage-diet`）では、メインの1歩の文脈は平均 203,097 トークンだった
- 同じ集計の見積もりでは、メインの文脈の 20 万トークンを超えた分を区切ると、消費は最大で約 25% 減る。この値は重なりを除かない上限で、見込みではない
- 自動の圧縮には任せられない。2026-09-21 の実測で閾値は 967,000 トークンで、セッション限りの設定で窓を小さくしても閾値は動かなかった（`docs/history/decision.md`「chat-mode.md 4.9 記憶の圧縮と忘却（実測）」）。そのあと Claude Code 2.1.334 の変更履歴に、既定の閾値を約 400K へ下げる記述が加わった（段階的な適用）。約 400K でも 20 万トークンを超えた分は残るので、決定は変えない

## 利用者が決めたこと（2026-12-22）

- 自動で区切るのは `/loop` のときだけ。1件を main へ送ったあと、次のタスクに着手する前に区切る

論点 1〜4 の形は書き手が決定した。

## 前提の裏取り

行番号は 2026-12-22 の main（`70317e37a`）のもの。

| 前提                                                                     | 確かめた場所                                                                                                              | 結果                                                                                                                                             |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1件の終わり方が記録に残る                                                | `src/shared/report/report-task.ts:11`、`src/shared/session/session-record.ts:138`                                         | `report` の記録が `task.outcome`（`finished`・`stopped`・`awaiting-answer`）を持つ                                                               |
| 予約の依頼文が記録に残る                                                 | `src/server/session-driver/core/message/sdk-message.ts:332-341`、`src/shared/session/session-advance-record.ts:80-106`    | `tool-started` が引数を運び、`tool` の記録の `input` に入る。文字列は 8000 字で切る（`MAX_TOOL_TEXT_LENGTH`）                                    |
| 残っている予約の件数が分かる                                             | `src/server/session-driver/adapter/sdk/sdk-stop-hook.ts:61-66`、`src/shared/session/session-state.ts:251-255`             | `Stop` フックの `session_crons` の件数が `scheduledWakeups` に入る。`turn-finished` より先に届く                                                 |
| 利用者の発言が種類ごとに記録に残る                                       | `src/shared/session/session-record.ts:111,123,197`                                                                        | `request`・`aside`・`question` の記録。予約で始まるターンは `turn-resumed` で、`request` の記録を持たない                                        |
| 手が空いているかを状態だけで判定する前例がある                           | `src/server/session/core/hibernation-hold.ts:14-22`                                                                       | 休止の判定 `holdsAwake` が、進行中のターン・答え待ち・拒否への答え待ち・バックグラウンドタスク・予約を読む                                       |
| 記録を残さずに文を送る口と、依頼として送る口がある                       | `src/server/session-driver/core/session-driver.ts:176,169`、`src/server/session-driver/adapter/sdk/sdk-driver.ts:338,324` | `promptWithoutRecord` と `prompt`                                                                                                                |
| 会話が消えた合図が届き、記録が空になる                                   | `src/server/session-driver/core/message/sdk-message.ts:150-152`、`src/shared/session/session-advance.ts:367`              | SDK の `conversation_reset` を `conversation-cleared` に変換し、畳み込みが `records` を空にする                                                  |
| イベントを畳んだ直後の状態を読む場所がある                               | `src/server/session/core/session-generation-start.ts:175-182`                                                             | `receiveIfCurrent` が、いまの代のイベントだけを畳み、畳んだあとの状態を休止の目覚ましへ渡す                                                      |
| 駆動の起こし直しは旧い代を先に閉じる                                     | `src/server/session/core/session-manager.ts:105-107`                                                                      | `restart` は新しい駆動を起こす前に `generation.close()` を呼ぶ                                                                                   |
| 新しいセッションの起こし方は1つで、実行設定を既定から読む                | `src/server/session/core/session-launch.ts:134,168`                                                                       | 起動も起こし直しも `createSessionLaunch` を通り、`readSessionDefault()` の値を駆動へ渡す。会話の途中で変えたモデル・effort・許可モードは渡らない |
| どこへ送ったかを tsukumo は読まない                                      | `docs/architecture/workflow-contract/port-and-return.md:43`                                                               | 「どこへ送ったかは tsukumo の関心にしない」                                                                                                      |
| 走っているレーン・止めたレーンがあると `finished` の `report` は通らない | `src/server/report/core/review/report-review.ts:226-240`、`src/server/report/core/review/work-plan-closing-fit.ts:46-51`  | 審査が差し戻す                                                                                                                                   |

## 計測

### SDK の試行

Agent SDK 0.3.353（同梱の CLI 2.1.353）に、架空の依頼を haiku で渡した。実物の会話と transcript は使っていない（`docs/coding-standards/conversation-content.md`「会話内容の扱い」）。

| 確かめたこと                                                       | 結果                                                                                                                    |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `/clear` のあとの実行設定                                          | 途中で変えたモデル・effort・許可モードが残る                                                                            |
| `/clear` のあとの予約                                              | 残る。公式の文書に書かれていない動作                                                                                    |
| `/clear` に掛かる時間                                              | 約 0.3 秒。費用は 0                                                                                                     |
| `/clear` のターンの `Stop` フック                                  | 届かない。`report` を求める関所は働かない                                                                               |
| `report` と同じ `claude/endTurn` で閉じたターンの `Stop` フック    | 届く。`session_crons` に予約が載る                                                                                      |
| 送り直したターンが旧い予約の時刻より長く続き、最後に予約を置いた   | 旧い予約はターンの途中で発火せず、新しい予約に置き換わる。以後の発火は1周に1回                                          |
| 送り直したターンの最後に `ScheduleWakeup` を `stop: true` で呼んだ | 旧い予約も消え、発火しない                                                                                              |
| 送り直したターンの最後に何も置かずに終えた                         | 旧い予約がターンの直後に1回だけ発火する。新しい会話に `ScheduleWakeup` の記録が無いので、会話の更新の条件には当たらない |
| `ScheduleWakeup` の `prompt` と依頼文の一致                        | 最後の試行の8回すべてで一致した。実際の会話での一致は、中身を読まない規約のため確かめていない                           |

### 記録の集計

2026-12-08〜12-22 の使用量の記録と `report` の記録（数・時刻・ID だけの記録）を集計した。

- 予約で回った2つのセッションでは、`finished` の `report` 29 回のすべてで、同じターンに `ScheduleWakeup` がある
- 予約が 0 回で3件以上を進めたセッションが 17 ある（94 タスク）。1つの依頼の中で続けて進めた会話で、利用者と話しながら進めた会話と件数では区別できない

## 決めたこと

### 論点 1: 見分け方は、予約の依頼文の一致と `report` の `finished`

**採る: `turn-finished` を畳んだ直後の `SessionState` が次の条件をすべて満たすときだけ、会話を更新する。**

| 読む事実             | 条件                                                                                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1件を終えた          | 最後の `report` の記録が `task.outcome` の `finished` で、その後ろに `tool`・`detail`・`request`・`aside`・`question`・`turn-failure`・`turn-interrupted` の記録が無い（このターンを閉じた `report`）。`speech`・`reaction` は無視する |
| ループである         | メインの最後の `ScheduleWakeup` の記録が成功していて、`input.prompt` が最後の `request` の `text` と一致する                                                                                                                           |
| ループが続く         | `scheduledWakeups` が1以上                                                                                                                                                                                                             |
| 利用者と話していない | 最後の利用者の発言（`request`・`aside`・`question`）がその `request` で、画像と文書が付いていない                                                                                                                                      |
| 手が空いている       | 仕事モードで、ターンが失敗も中断もなく終了し、`pending`・`permissionDenials`・`backgroundTasks` が空                                                                                                                                   |

- 読むのは Claude Code の `ScheduleWakeup` の契約（同じ依頼文を `prompt` に渡す）と tsukumo の `report` の契約だけ。スキルの名前にも `/loop` の語にも依存しない（`docs/architecture/adr/0024-no-skill-dependency.md`）
- 「main へ送った」は `task.outcome` の `finished` で代用する。どこへ送ったかを tsukumo は読まない
- 間隔を指定した `/loop 5m …` は `CronCreate` を使うので対象外。繰り返しの予約は `/clear` のあとも残り、依頼文を送り直すと二重に進む
- 条件が欠けた理由は `chat`・`busy`・`not-finished`・`no-self-wakeup`・`user-spoke` の語で返し、診断の記録に語だけを残す。依頼文は残さない。更新が起きない状態が続いたときに、原因の条件を特定するため
- レーンで並行に進めた組は、組の全部が決着して `report` が通ったときに1回だけ更新する。走っているレーンがあると `report` が差し戻されるので、レーンのための条件は足さない

| 案                                          | 物差し                                                                                                         | 判定     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------- |
| 予約の依頼文の一致と `report` の `finished` | 契約の事実だけで決まる。事実が欠けたら更新しない側に倒れる                                                     | 採る     |
| 予約の件数だけで見分ける                    | 予約 0 回で続けて進めた 17 セッションに当たらない。別の用件の予約を1件置いた利用者の会話を、ループと誤判定する | 採らない |
| 依頼文が `/loop` で始まるかを見る           | 特定のコマンドの名前をコードに書くことになり、別の呼び方のワークフローで効かない                               | 採らない |
| ship の結果（`tw` の出力）を読む            | ワークフローの道具に依存し、どこへ送ったかを読まない契約に反する                                               | 採らない |

### 論点 2: 主体は server、口は `/clear` と依頼文の送り直し

**採る: server の代（`SessionGeneration`）が `SessionDriver.promptWithoutRecord` で `/clear` を送り、`conversation-cleared` と `/clear` 自身の `turn-finished` を受けてから、`SessionDriver.prompt` で依頼文を `request` として送る。新しい口は作らない。**

- 送り直した依頼文は `request` の記録になるので、次の1件も同じ条件で判定できる
- `/clear` が効かなかったときは何もしない。残った予約が旧い会話でループを続ける
- 更新の途中で利用者が発言したら送り直さない。残った予約がループを続ける
- 二重の発火を防ぐ専用の状態は足さない。新しい予約が旧い予約を置き換え、`stop: true` が旧い予約も消す（計測）。何も置かずに終えたときは余計な1回が進むが、停止規則（`tw loop-check`）に当たるか、着手できるタスクが無いことで終わる

| 案                                                     | 物差し                                                                                                                 | 判定     |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------- |
| `/clear` を送り、依頼文を送り直す                      | 会話の途中で変えた実行設定が残る。失敗しても予約が残り、ループは止まらない。約 0.3 秒・費用 0                          | 採る     |
| `/clear` だけを送り、残った予約の発火に任せる          | 予約が残るのは文書に無い動作。発火のターンは `request` の記録を持たないので、2件目から見分けられない                   | 採らない |
| 駆動を起こし直して新しいセッションを始める             | 旧い代を先に閉じるので、起動に失敗するとループごと止まる。実行設定を既定から読むので、途中で変えた値を渡す口が別に要る | 採らない |
| スキルが MCP ツールで更新を頼む                        | 契約のツールが1つ増え、呼ばないワークフローでは効かない。1件の終わりは `report` がすでに伝えている                     | 採らない |
| mods の `$.session.load`（Claude Code 2.1.333 で追加） | 端末の外では拒否される（2.1.354 の型の説明の「Rejects … outside the terminal」）。tsukumo は SDK で動かす              | 採れない |

### 論点 3: 渡すのは利用者の依頼文だけ

**採る: 次の会話へ渡すのは、`request` の記録の `text` だけにする。**

- あらすじ・要約・ワークプラン・前のタスクの経緯は渡さない。タスクの状態は Beads、停止規則の件数は `tw` の台帳が持ち、どちらも会話の外にある
- 依頼文は `session_crons[].prompt` から取らない。1000 字で切れているため
- ほかの予約には触れない。`/clear` のあとも残るので、読むことも作り直すこともしない
- 次の1件は、前の1件の結果が会話に残っていることを前提にできない。これは契約として `docs/architecture/workflow-contract/port-and-return.md` に書く（後段）

| 案                         | 物差し                                                                                                         | 判定     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- | -------- |
| 依頼文だけを渡す           | 次の1件に必要な状態は会話の外にある。文脈が最小になる                                                          | 採る     |
| 前の会話のあらすじを添える | タスクは互いに独立で、読み手がいない。文脈を減らす目的に反し、依頼文が変わって予約の `prompt` との一致も崩れる | 採らない |
| 残りの予約を読んで作り直す | 予約は残るので二重になる。予約の依頼文は 1000 字で切れていて復元できない                                       | 採らない |

### 論点 4: 画面は、終えた会話の一覧を先頭に置き、切り替え画面から戻る

**採る: 更新した会話の先頭に `conversation-renewed` の記録を1件置く。中身は、そのループで終えた会話の一覧（セッションID・タスクの ID と名前・`report` の `favor`）。更新するたびに、前の一覧へ1件足す。**

- `/clear` は画面からレポートも消す。利用者があとで動く用件（`favor`）を読めるように、一覧に持たせる
- 一覧の行を押すと、その会話を選んだ状態で切り替え画面を開く。行から直接は切り替えない。切り替えは駆動の起こし直しで（`src/server/session/core/session-command.ts:214`）、`--resume` で戻らないループの予約が消える
- 前の会話の要約は、切り替え画面が transcript から読む既存の表示に任せる（`docs/architecture/screen-design/nav-room-and-switch.md`「切り替え画面」）
- 迎えの挨拶は書き直さない。`conversation-cleared` で書き直す今の処理（`src/wiring/welcome-greeting.ts:106`）を、更新のときは行わない。すぐに依頼が続き、挨拶は読まれない
- 送り直した依頼は、利用者の活動の時刻に数えない（`src/server/session-driver/core/present-scene-keeper.ts:56`）
- 続きから起こした画面には、この記録を戻さない。transcript に無く、会話の一覧は切り替え画面が持つ
- 記録の見た目（行の形と置き場）は決めない。画面のタスクで見本を出し、利用者が選ぶ。決まった形は `docs/architecture/screen-design/conversation-phase.md`「会話の更新の一覧」

| 案                             | 物差し                                                             | 判定     |
| ------------------------------ | ------------------------------------------------------------------ | -------- |
| 終えた会話の一覧を記録に持つ   | ループが何件進んでも、用件と戻り先が1か所に残る                    | 採る     |
| 直前の1件だけを知らせる        | 2件前より古い会話の用件が、切り替え画面で1件ずつ開くまで分からない | 採らない |
| 何も出さない                   | レポートが消えた理由が分からず、用件を見落とす                     | 採らない |
| 行から直接その会話へ切り替える | 予約が消え、押しただけでループが止まる                             | 採らない |

## データの形

判定は状態から導く純粋関数にし、更新の途中の進行だけを server の代が持つ。

```ts
// src/server/session/core/loop-renewal.ts
type LoopRenewal =
  | {
      readonly kind: "none"
      readonly reason: "chat" | "busy" | "not-finished" | "no-self-wakeup" | "user-spoke"
    }
  | {
      readonly kind: "ready"
      readonly loopRequest: string
      readonly past: readonly FinishedConversation[]
    }
function loopRenewalOf(state: SessionState): LoopRenewal

// src/server/session/core/event/loop-renewal-watch.ts
type RenewalPhase =
  | { readonly kind: "watching" }
  | {
      readonly kind: "clearing"
      readonly loopRequest: string
      readonly past: readonly FinishedConversation[]
    }
  | { readonly kind: "cleared"; readonly loopRequest: string }

// src/shared/session/session-record.ts に足す記録。同じ中身のイベントも足す
type FinishedConversation = {
  readonly sessionId: SessionId
  readonly task: { readonly id: string; readonly name: string }
  readonly favor: string
}
type ConversationRenewedRecord = {
  readonly kind: "conversation-renewed"
  /** 1件以上。古い順 */
  readonly past: readonly FinishedConversation[]
  readonly time: RecordTime
}
```

| いまの `RenewalPhase` | 届いたイベント                             | すること                      | 次の `RenewalPhase` |
| --------------------- | ------------------------------------------ | ----------------------------- | ------------------- |
| `watching`            | `turn-finished` で判定が `ready`           | `/clear` を送る               | `clearing`          |
| `clearing`            | `conversation-cleared`                     | `conversation-renewed` を流す | `cleared`           |
| `clearing`            | `turn-finished`（`/clear` が効かなかった） | 何もしない                    | `watching`          |
| `cleared`             | `turn-finished`                            | 依頼文を `request` で送る     | `watching`          |
| `clearing`・`cleared` | 利用者の `request`・`aside`                | 送り直しをやめる              | `watching`          |
| どれでも              | `session-ended`・代の交代                  | 捨てる                        | `watching`          |

- イベントを読む場所は `receiveIfCurrent`。`promptWithoutRecord` は `turn-started` をその場で流すので、`RenewalPhase` を進めてから呼ぶ
- `past` は、いまの記録にある `conversation-renewed` の `past` に、終えた1件を足して作る。セッションIDは `/clear` を送る前の状態から取る。件数や印を別に持たない

| 案                                                                      | 物差し                                                                                                                               | 判定     |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 記録から毎回導き、更新の途中だけを代が持つ                              | 依頼文を1か所だけが持つ。欠けた事実は更新しない側に倒れる。休止の `hibernation-hold.ts` と `hibernation-alarm.ts` が同じ分け方の前例 | 採る     |
| `SessionState` にループの欄（依頼文と終えた件数）を足し、イベントで畳む | 依頼文を記録と二重に持つ。利用者の発言・予約の消滅のたびに欄を外す処理が要り、1つ漏れると利用者と話している会話を更新する            | 採らない |

## 変わる文（書き換えは後段が行う）

- `docs/architecture/runtime-flow.md`「依頼」: server が会話を更新して依頼文を送り直す順序
- `docs/architecture/session-restore.md`: `conversation-renewed` の記録を続きから起こした画面に戻さないこと
- `docs/architecture/workflow-contract/port-and-return.md`: 予約を置いて `finished` の `report` で閉じると会話が更新され、次の1件は会話に残った結果を前提にできないこと

## 失うものと残る誤判定

- 更新した会話では、前のタスクのレポートを読むのに切り替え画面を開く必要がある。開いて切り替えるとループの予約が消える
- 予約も `report` も置かずに1つのターンの列で進める会話は更新されない。24 件・25 件を `finished` 0 回で進めたセッションが2つある（記録の集計）。スキルの側を「1件ごとに予約を置き、`report` で閉じる」形にそろえて減らす（後段）
- 8000 字を超える依頼文は、記録の `input.prompt` が切れていて一致しない。更新しないだけで、ループは今と同じに続く
- 別の用件の一回きりの予約が残り、ループの予約は発火済みで、次の予約を置かずに `finished` で終わったときは、ループが終わっているのに更新する。害は、送り直した依頼が1回余計に進むこと。停止規則に当たるか、着手できるタスクが無ければ終わる

## 見直す条件

- 予約で進めた会話なのに診断の記録が `no-self-wakeup` ばかりなら、実際の会話で `ScheduleWakeup` の `prompt` が依頼文と一致していない。一致の条件を見直す（予約の無い会話の `no-self-wakeup` は正常）
- 更新を入れて 14 日後に、メインの1歩の平均の文脈が 203,097 トークンから減っていなければ、更新する時機を見直す
- `/clear` で予約が消える版の Claude Code になったら、利用者の発言で送り直しをやめたときにループが止まる。続ける手段が要るかを見直す
- 自動の圧縮の閾値が 20 万トークン付近まで下がったら、会話の更新と圧縮のどちらに任せるかを見直す
