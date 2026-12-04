# 会話の流れの文法の確認記録: 前提を確かめた場所とコマンド（2026-11-16）

ステータス: 採用

ADR 0062 の `docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md`「実物で確かめたこと」を、文書の上限に収めるために分けた子。決定は親が持ち、この文書は前提を確かめた場所と結果だけを持つ。

## 実物で確かめたこと

2026-11-16 の作業ツリー（7100b8615 の上）で確かめた。疑似セッション（`fixture/fake-session/`）は架空の会話で、実物の会話は読んでいない。

| 前提                                   | 確かめた場所か打ったコマンド                                   | 結果                                                      |
| -------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| 論点 1: 記録で「同じ応答」を判定できる | `src/shared/session/session-record.ts` の `SessionRecord`      | できない。記録は応答の区切りを持たない（注 a）            |
| 論点 1: セリフと `work_plan` は両順    | `speech-review.ts` と、疑似セッションの event を `jq` で数えた | あり得る（注 b）                                          |
| 論点 2: 締めのセリフは紙のあと         | `report-review.ts` の `pass`                                   | 届く。`report` の記録のすぐ後ろに `speech` が出る（注 c） |
| 論点 2: 書いている間に締めは無い       | `turn-progress.ts` の `ReportDrafting`                         | 無い。`drafting` は部品の列だけで `closing` を持たない    |
| 論点 3: 道具の名前と入力が取れる       | `work-activity.ts`・`tool-summary-field.ts`                    | 取れる（`TurnStep` の `name`・`input`）                   |
| 論点 3: 委譲中に役と中身が取れる       | `work-activity.ts`・`workflow-step.ts`                         | 一部（注 d）                                              |
| 論点 3: 再試行の回数が取れる           | `api-trouble.ts` の `ApiTrouble`                               | 取れる（`attempt`・`maxRetries`）。記録には残らない       |
| 論点 8: 空の入力欄の ↑ が空いている    | `use-suggestion.ts` の `onKeyDown`、`ArrowUp` の grep          | 空いている。↑ は候補が出ているときだけ効く                |
| 論点 10: 理由と詳細が記録にある        | `turn-failure.ts`・`turn-failure-block.ts`                     | ある。種類だけで、試した回数は無い                        |
| 論点 10: 残ったものを導ける            | `session-record.ts` の `work-plan`・`tool`                     | 導ける（注 e）                                            |
| 論点 10: 中断を記録から見分けられる    | `turn-failure.ts` の `TurnEnding`                              | 見分けられない（注 f）                                    |
| 確かめに使える場面がある               | `node scripts/capture/capture-view.ts --list-scenes`           | 140 行（注 g）                                            |

- 注 a: `speech`・`work-plan`・`report` は応答の区切りも呼び出しの束も持たない。判定できるのは記録の位置の隣だけ。
- 注 b: `SpeechReview.pass` は `speak-called` を同じ呼び出しの `tool-finished` まで預かって `speech` にするので、同じ応答に並べた呼び出しは結果の届く順で前後する。疑似セッションでは「speech → work-plan」が4本（`work-plan.json` ほか）、「work-plan → speech」が4本（`phone-phases.json` ほか）。
- 注 c: `pass` が `[kept, event, ...closingSpeech(kept), ...]` を返す。疑似セッションでは「report → speech」が3本（`report-ask-answered.json` ほか）。
- 注 d: サブエージェントは `Agent` の入力（`subagent_type`・`description`）と中の手順（`nested`）。ワークフロースクリプトの agent は段の題（`WorkflowProgress` の `phaseTitle`）と走っている手順だけで、役の名前は運ばれない。
- 注 e: 済んだフェーズは最後の `work-plan` の記録（`current`）、ファイルは `status` が `succeeded` の `Edit`・`Write` 系の `tool` の記録の `file_path`。
- 注 f: `turn-failure` は `failed` のときだけ積み、`interrupted` は `TurnEnding` の `ended` に畳まれて完了と同じになる。`work-plan-stopped.json` はフェーズを止めた疑似セッションで、中断ではない。
- 注 g: `work-plan`・`api-failure`・`current-work-failed`・`delegated-range`・`closing-narration-quick`・`question-brief` などがあり、後段の目視に使える。
