# キャラクターの声と姿の確認記録: 前提を確かめた場所とコマンド（2026-11-18）

ステータス: 採用

ADR 0063（`0063-character-voice-place-and-bearing.md`）の「実物で確かめたこと」を、文書の上限に収めるために分けた子。決定は親が持ち、この文書は前提を確かめた場所と結果だけを持つ。

2026-11-18 の作業ツリー（209efdcb5 の上）で確かめた。疑似セッション（`fixture/fake-session/`）は架空の会話で、実物の会話は読んでいない。`jq` は場面の `steps` の `kind`・`outcome.kind`・`tasks` の数・`report` の `task` と `checks[].status` だけを取り出した。

| 前提                                       | 確かめた場所か打ったコマンド                   | 結果                                            |
| ------------------------------------------ | ---------------------------------------------- | ----------------------------------------------- |
| 論点 1: 反応の記録は流れの行になる         | `conversation-stream.ts`                       | なる（`origin: "reaction"` の `say`）           |
| 論点 1: 迎える場面にセリフの行が無い       | `main-view.tsx` の `view.kind === "welcome"`   | 無い。`<Welcome />` と `<Inquiry />` だけを描く |
| 論点 1: 定位置に出す反応を状態から選べる   | `ShownReaction`・`reactionKindOf`              | 選べる（`welcome`・`idle`）                     |
| 論点 1: 待ちの一言は紙の後ろに積まれる     | `lastWaitingLine`、場面 `waiting-idle`（注 a） | 積まれる（`report` の後の `reaction`）          |
| 論点 3: 今の尾は決まった形で、完了後は無い | `StreamTail`・`livenessOf`                     | 決まった形。作業中・答え待ちでないと尾が無い    |
| 論点 3: パックに顔の位置の欄が無い         | 白鈴の `character.json`                        | 無い。`face` は顔の絵の欄で使用済み             |
| 論点 3: 立ち絵の表情が従うセリフ           | `use-character-view.ts` の `expression`        | 留めたセリフ → 反応 → `speechExpression` の順   |
| 論点 5: 動きの材料は3つだけ                | `PortraitMotionInput`                          | 3つ。背景の作業・答え待ちを見ない               |
| 論点 5: 背景の作業を待つあいだは呼吸       | 場面 `work-strip-background`（注 a）           | ターンが閉じて `reading`（呼吸）                |
| 論点 5: ターンが閉じるたびに跳ねる         | 場面 `background-task`（注 a）                 | 2回とも `ended` で `success` が2回              |
| 論点 5: 中断を見分けられる                 | `TurnEnding`・記録の `turn-interrupted`        | `ending` では不可、記録でなら可（注 a）         |
| 論点 5: 答え待ちと聞いた時刻が取れる       | `conversationMoment`・`StampedPendingAsk`      | 取れる（`askedAt`）                             |
| 論点 5: 答えの記録に時刻がある             | `session-record.ts` の `question`              | 無い（`request`・`aside` は `time` を持つ）     |
| 論点 8: 祝う条件を記録から判定できる       | 記録の `report`、`report-task.ts`              | できる（`task`・`checks` を持つ。注 e）         |
| 論点 8: 祝う場面と祝わない場面がある       | 3つの場面の `report`（注 a）                   | ある（注 a）                                    |
| 論点 8: 光の色の出どころ                   | 白鈴の `character.json`                        | `accent`（`#f9c3cd`）がある                     |
| 論点 8: 動きを減らす設定                   | `theme.css` の `reduce`                        | 動きを 0.01ms・1回に縮める                      |
| 論点 9: 字数の残り                         | `token-budget.ts`（注 b）                      | 注 b                                            |
| 論点 9: 差し込む値が取れる                 | `attempt`・`resetsAt`・`recommendation`        | 取れる（`resetsAt` は無いことがある）           |
| 論点 10: ふつうの依頼もフックを通る        | `handbackNoteHooks` とそのテスト（注 c）       | 通る（いまは `{}` を返すだけ）                  |
| 論点 10: 材料の出どころがサーバにある      | 注 f のファイル                                | ある（依頼の時刻は `request` の `time`）        |
| 論点 11: ADR 0058 に足せる字数             | `token-budget.ts` に ADR 0058 を渡した         | 残り 9 トークン（論点 11）                      |
| 確かめに使える場面がある                   | `capture-view.ts --list-scenes`                | 141 行（注 d）                                  |

- 注 a: 疑似セッションの場面の並び。`waiting-idle` は request → speech → report → turn-finished。`work-strip-background` は background-tasks-changed（1件）→ turn-finished（completed）。`background-task` は turn-finished（completed）が2回。`turn-interrupted` は turn-finished（interrupted）で、`TurnEnding` は中断を完了と同じ `ended` に畳み、記録の `turn-interrupted`（`session-record.ts`）だけが中断を言う。`report` は、`report-task-finished` が `task.outcome` が `finished`・`checks` が空、`report-task-verdict` が `finished`・`checks` が `ok`×3 と `unverified`×1（旧い状態の名前で、読むときに今の状態へ直す）、`waiting-idle` が `task` が `none`。
- 注 b: `speech-cadence.ts` 4018・`report-tool.ts` 526・`written-reaction.ts` 4002・`welcome-line.ts` 4275・`portrait-motion.ts` 3721・`shown-reaction.ts` 1832（上限はどれも 5000）。
- 注 c: `src/server/session-driver/adapter/sdk/sdk-handback-note-hook.ts` は、頭の合わない入力に `{}` を返し、サブエージェントの入力（`agent_id`）を外す。`test/server/session-driver/adapter/sdk/sdk-query-seed-handback-note.test.ts` の「返却でない入力とサブエージェントの中の入力では何も返さず、注記を取り出さない」が、ふつうの依頼（`架空の依頼`）でフックが呼ばれる形を書いている。SDK が実機でふつうの依頼にもこのフックを掛けるかは、いまの様子の段（送る順の 12）が実機で確かめる。
- 注 d: `welcome-greeting`・`waiting-idle`・`session-resume`・`work-strip-background`・`background-task`・`work-strip-ask`・`turn-interrupted`・`report-task-finished`・`api-failure`・`rate-limit` があり、後段の目視に使える。
- 注 e: `task.outcome` は `finished`・`stopped`・`awaiting-answer`（`report-task.ts`）、`checks[].status` は `ok`・`ng`・`unobserved`・`blocked`（`report-check-view.ts`）。
- 注 f: 時刻の帯は `welcome-greeting.ts` の `timeBandOf`、経過の帯は同じファイルの境目、今日終えた数は `daily-achievement.ts`、使用量は `sdk-plan-usage.ts`、次の札は `SessionState.recommendation`。再試行の回数は `api-trouble.ts` の `attempt`、戻る時刻は `rate-limit.ts` の `resetsAt`。
