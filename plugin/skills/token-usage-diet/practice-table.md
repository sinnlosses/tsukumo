# 公式プラクティスの対応表

SKILL.md の4章「何を候補にするか」で読む参照。15 行すべてを集計の数と照らし、しきい値を越えた行だけを候補にする。「仮」はしきい値の根拠が薄い初期値。「失うもの」の詳しい目安は `tradeoffs-and-scope.md` にある。
SDK を上げて `test/architecture/sdk-setting-key.test.ts`（型検査）が落ちたら、増減した設定の鍵をこの表と照らして行を見直す。

| 区分                       | 信号                                                     | しきい値                                                                                                 | 対策                                                                                               | 失うもの                                         | `kind`             | 出典                                                                                                                     | 取得日         |
| -------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------- |
| ツール定義の遅延           | 名前を指した ToolSearch の回数（ツールごと）             | 同じツールが 7 日で 20 回以上（仮）                                                                      | そのツールを常時読み込みにする（MCP サーバの `alwaysLoad`、SDK の `tool()` の `alwaysLoad`）       | 定義のトークンが常駐する                         | なし               | https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool ・ https://code.claude.com/docs/en/mcp.md | 2026-11-27     |
| 未使用の MCP ツール        | 定義があり呼び出しが 0 回                                | 7 日以上の期間で 0 回                                                                                    | サーバごと外す                                                                                     | そのツールが使えなくなる                         | `unused-mcp`       | https://code.claude.com/docs/en/mcp.md                                                                                   | 2026-11-27     |
| スキル一覧                 | `Skills` の重さと、`Skill` の呼び出しが 0 回のスキルの数 | 30 日で 0 回が 5 件以上（仮）                                                                            | 設定の `skillOverrides` を `name-only` にする。プラグインのスキルには効かないので `/plugin` で扱う | 説明文が無いと自動では選ばれにくくなる           | `skill-definition` | https://code.claude.com/docs/en/skills.md                                                                                | 2026-11-27     |
| メモリ                     | メモリファイルの大きさ                                   | MEMORY.md が 200 行か 25KB を超える                                                                      | 索引の行を短くし、詳細を別ファイルへ移す                                                           | 起動時に読めていた内容が、読みに行くまで見えない | `memory-file`      | https://code.claude.com/docs/en/memory.md                                                                                | 2026-11-27     |
| キャッシュ                 | キャッシュ読み ÷ キャッシュ作成の倍率                    | 倍率が低い（セッションを切りすぎ・前置きを変えすぎ）と読める。高いときは定義を減らす効きがそのぶん大きい | セッションを切りすぎない・前置きを変えない                                                         | なし                                             | `cache-reuse`      | https://code.claude.com/docs/en/prompt-caching.md                                                                        | 2026-11-27     |
| コンテキスト長             | main の 20 万以上のステップの超過分                      | 超過分が読みの 5% 以上（仮）                                                                             | 設定の `autoCompactWindow` を下げるか、タスクの区切りでセッションを新しくする                      | 圧縮で会話の細部が落ちる                         | `session-length`   | https://code.claude.com/docs/en/model-config.md                                                                          | 2026-11-27     |
| サブエージェントの常駐文書 | 起動時の指示ファイルとスキル一覧の大きさ × ステップ数    | エージェントの読みの 10% 以上（仮）                                                                      | 役ごとに `omitClaudeMd`・`Skill` を外す・`skills` で事前に読み込む・モデルを役に合わせる           | 規約とメモリがその役に届かなくなる               | `subagent-share`   | https://code.claude.com/docs/en/sub-agents.md                                                                            | 2026-11-27     |
| 並列呼び出し               | 読み取りの連続区間の 2 ステップ目以降の割合              | 持ち場のステップの 20% 以上（仮）                                                                        | エージェントの定義と指示に「独立した読み取りは同じ応答にまとめる」を足す                           | なし（効果は未確認）                             | なし               | https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use                                          | 2026-11-27     |
| 出力の上限                 | 結果のバイト数が大きいツール                             | 1回あたりが大きいもの（絞り込みが効く）と、回数が多いもの（使い方が論点）を拾う                          | 絞り込み、MCP は `MAX_MCP_OUTPUT_TOKENS`                                                           | 切り捨てで見落とす                               | `tool-result`      | https://code.claude.com/docs/en/mcp.md                                                                                   | 2026-11-27     |
| 自動判定の拒否             | 拒否の種類ごとの回数                                     | 「フックが入力を変えた」と巻き添えの合計が 7 日で 20 回以上（仮）                                        | フックの入力の差し替えを直す                                                                       | なし                                             | なし               | `docs/research/auto-mode-denial-routing-trial-2026-11-26.md`                                                             | 2026-11-27     |
| 単発の大口                 | しきい値以上のワークフローの実行                         | 集計の定数のまま                                                                                         | 恒常的な消費と分けて言い、実行の前に規模の目安を言う                                               | なし                                             | なし               | 実測                                                                                                                     | 2026-11-27     |
| speak だけのステップ       | 記録の `speakOnlySteps`                                  | 日ごとの数が前の週より増えている（仮）                                                                   | `speak` を次のツールと同じ応答に並べる                                                             | なし                                             | なし               | 実測                                                                                                                     | 2026-11-27     |
| モデルの配分               | モデル別の割合（2 列）                                   | 設けない（表で見せるだけ）                                                                               | 配分は利用者が決める                                                                               | 品質と速さ                                       | `model-choice`     | https://code.claude.com/docs/en/model-config.md                                                                          | 2026-11-27     |
| 上限の数え方               | 種類の内訳（2 列）                                       | 設けない（物差しの断り書き）                                                                             | 割合を 2 列で言う                                                                                  | なし                                             | なし               | https://support.claude.com/en/articles/9797557-usage-limit-best-practices                                                | 2026-11-27     |
| Claude Code の診断         | `proposal` の戻り値の診断の行（要因・推奨・帰属の割合）  | 取得できたときだけ                                                                                       | 関係する提案の根拠に 1 句で足す（範囲と概算を断る）                                                | なし                                             | なし               | SDK の型定義の `behaviors`                                                                                               | 取得できたとき |

## 信号の読み場所

| 区分                       | 読み場所                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ツール定義の遅延           | `summarize_events.py` の `events.toolSearch.selectedNames`（名前ごとの回数）                                                                                        |
| 未使用の MCP ツール        | `summarize_usage.py` の `unused_mcp_tools.servers`・`rows`                                                                                                          |
| スキル一覧                 | `context.categories` の `Skills`・`context.items.skills`（重さ）と `events.skills`（呼び出し回数。無い名前が 0 回）                                                 |
| メモリ                     | `context.items.memoryFiles`（大きさのトークン。行数は集計に無い）                                                                                                   |
| キャッシュ                 | `totals.overall.cacheReadPerCreation`                                                                                                                               |
| コンテキスト長             | `summarize_scopes.py` の `mainContext.thresholds` のうち `threshold` が 200000 の行の `excessOfAllReadPct`                                                          |
| サブエージェントの常駐文書 | `summarize_resident.py` の `resident[]` の `loads` × `meanBytes` と、`summarize_scopes.py` の `scopes.agent`・`scopes.workflow`（割合が出ないときは「集計に無い」） |
| 並列呼び出し               | `summarize_scopes.py` の `composition.<持ち場>.readRunExcessPct`                                                                                                    |
| 出力の上限                 | `summarize_usage.py` の `tools.by_bytes`                                                                                                                            |
| 自動判定の拒否             | `summarize_events.py` の `events.denials.byKind`（`hook-changed` ＋ `collateral` の合計）                                                                           |
| 単発の大口                 | `summarize_resident.py` の `bursts.bursts`                                                                                                                          |
| speak だけのステップ       | `summarize_usage.py` の `speaking[].speakOnlySteps`（日ごと）                                                                                                       |
| モデルの配分               | `summarize_usage.py` の `totals.by_model`                                                                                                                           |
| 上限の数え方               | `summarize_usage.py` の `totals.overall.typeSharePct`・`typeSharePctByPrice`                                                                                        |
| Claude Code の診断         | `usage_review_stage` の `proposal` の戻り値。取得できたときだけ使う                                                                                                 |

## `kind` と `target`

| 区分                       | `kind`             | `target`                         |
| -------------------------- | ------------------ | -------------------------------- |
| 未使用の MCP ツール        | `unused-mcp`       | サーバ名                         |
| メモリ                     | `memory-file`      | パス（日なし）                   |
| スキル一覧                 | `skill-definition` | スキル名（定義全体なら空）       |
| サブエージェントの常駐文書 | `subagent-share`   | 空                               |
| 出力の上限                 | `tool-result`      | ツール名                         |
| キャッシュ                 | `cache-reuse`      | 空                               |
| コンテキスト長             | `session-length`   | 空                               |
| モデルの配分               | `model-choice`     | 移す先のモデル（決めないなら空） |

`kind` が「なし」の区分は、候補に挙げて本文で言ってよいが、見直しのツール（`usage_review_result`）へ渡さない。

## 診断の読み方

`proposal` の段の戻り値に「Claude Code の診断」の行が付いたときだけ使う。付かなければ読まない。
診断は Claude Code が手元の transcript を走査した、この機械の全プロジェクトの概算で、割合は Claude Code の重み付き。

- 要因の鍵と表の区分の対応: `cache_miss` はキャッシュ、`long_context` はコンテキスト長、`always_on_context` はメモリ・スキル一覧・サブエージェントの常駐文書、`subagent_heavy` はサブエージェントの常駐文書、`high_parallel` は並列呼び出し、`large_tool_results` は出力の上限、`workflow` は単発の大口、`cron`・`max_effort` は対応なし
- 診断だけを根拠に提案を作らない。集計の数で候補になった提案の根拠に、対応する鍵の割合を 1 句で足す
- 割合は重なりがあるので足し合わせない。「上限の何 %」とは言い換えない
- tsukumo の記録の数と食い違うときは、範囲の違い（全プロジェクトか・重み付きか）を言って両方書く
