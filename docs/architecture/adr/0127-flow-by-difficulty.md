# 設定の欄 flow に値 by-difficulty を足し、difficulty が opus のタスクだけ pstack 流で進める（2026-12-12）

ステータス: 採用

**`tw config` の `flow` に3つ目の値 `by-difficulty` を足す。この値では、タスクの `difficulty` が `opus` なら pstack 流、それ以外（`sonnet`・`haiku`・未設定）なら script 流で進める。どちらの流れになるかは tw の中の1つの関数が決め、`tw claim` が台帳の `claim` の出来事と `CLAIMED` の行に解いた流れ（`script` か `pstack`）を載せる。`/next-task` は設定ではなく `CLAIMED` の行の流れで分かれ、`tw plan-phases` も同じ関数でタスクごとに流れを解く。台帳に残る値は今と同じ2値なので、`tw metrics --flow` はそのまま使える。**

この ADR は ADR 0107（pstack 流を `flow` の値として足した決定）の選び方の部分を広げる。ADR 0107 の段の並び・委譲先・検証役の決定は変えない。

## 何が困っていたか

- `flow` はリポジトリに1つの値なので、全タスクが同じ流れで進む。2026-12-03 に `pstack` へ切り替えてから、軽いタスクも全役 opus xhigh で走る
- 2026-12-12 に `tw metrics --days 14` を流れごとに取ると、着手からマージまでの中央値は script 流 856秒・pstack 流 2137秒（2.5倍）で、ADR 0045「6. 観察の基準」の1（1.25倍以内）と2（`verify_per_task` 2.2 → 2.7）を満たさない。マージ後7日以内の直し・戻しは 0/134 と 1/257 で差が見えない
- 段ごとの中央値の差は難しさで違う。委譲は sonnet で 99秒 → 395秒（4.0倍）、opus で 236秒 → 509秒（2.2倍）。レビュー（pstack 流は検証役）は sonnet で 150秒 → 398秒（2.7倍）、opus で 326秒 → 377秒（1.2倍）

## 利用者が決めたこと（2026-12-12）

次の項は蒸し返さない。

- `difficulty` が `opus` のタスクだけ pstack 流、それ以外は script 流で進むように流れを分ける

## 前提の裏取り

| 前提                                       | 確かめた場所                                                                                                              | 結果                                                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 設定の `flow` を読むのは4か所              | tsukumo-plugins の `skills/task-model/scripts` と `skills/next-task` を `grep` した（2026-12-12）                         | `tw_claim.py`（台帳への記録）・`tw_edit.py`（`plan-phases` の `task_flow=config.flow`）・`next-task/SKILL.md` 手順5・`layout.py` の `config_schema` |
| 台帳の `claim` は着手時の流れを持つ        | `tw_claim.py` の `tw_base.record(..., flow=layout.read_config(toplevel).flow)`                                            | 値は設定そのもの。`metrics.flow_of` は `FLOW_VALUES` の外の値を `script` と読む                                                                     |
| `CLAIMED` の行は `branch=` で終わる        | `tw_claim.py` の `_claim_branch_out`                                                                                      | `CLAIMED\t<ID>\t<場所>\tbranch=<枝>`。tsukumo の `src/` は `CLAIMED` を読まない                                                                     |
| `difficulty` は Beads の metadata          | `core/beads.py` の `DIFFICULTY_KEY`                                                                                       | 値は `haiku`・`sonnet`・`opus`。無いタスクもある                                                                                                    |
| tsukumo の設定の面は `flow` の値を持たない | `src/server/workflow-setting/core/workflow-setting-reading.ts`（`when` を schema から読む）。`src/` に `pstack` の語は0件 | 選択肢と `steps` の使う条件は schema だけで描く。値を足しても tsukumo のコードは変えずに出る                                                        |

## 決めたこと

### 値と解き方

| `flow` の値     | 画面の名前     | 説明                                              | `opus` のタスク | ほかのタスク |
| --------------- | -------------- | ------------------------------------------------- | --------------- | ------------ |
| `script`        | （今のまま）   | （今のまま）                                      | script 流       | script 流    |
| `pstack`        | （今のまま）   | （今のまま）                                      | pstack 流       | pstack 流    |
| `by-difficulty` | 難しさで分ける | difficulty が opus は pstack 流、ほかは script 流 | pstack 流       | script 流    |

- `script`・`pstack` の値は残し、全タスクを1つの流れに戻せる形を保つ
- 解くのは `core/layout.py` の純関数 `resolve_task_flow(config_flow, difficulty)` の1か所で、戻り値は `script` か `pstack`。`difficulty` が無い・語彙の外なら `script` 側に倒す
- `tw claim` は解いた流れを台帳の `claim` の出来事の欄 `flow` に残し、`CLAIMED` の行の末尾に `flow=<script|pstack>` の列を足す
- `tw plan-phases` は `config.flow` を直に渡さず、そのタスクの `difficulty` で `resolve_task_flow` を解いて `task_flow` に渡す
- `/next-task` の手順5は `CLAIMED` の行の `flow=` で `script-flow.md` か `pstack-flow.md` に分ける（`HOLD` の分岐は今のまま）。`pstack-flow.md`・`pstack-flow.js` の見出しと `whenToUse` の「`tw config` の `flow` が `pstack`」は「着手の流れが `pstack`」に改める
- `tw config --schema` の `flow` の `values` に `by-difficulty` を足し、`steps` の `when` の `values` を `["script", "by-difficulty"]` にする（並びは script 流で進むタスクが読む）
- `tw metrics --flow` の選択肢は `script`・`pstack` のまま。台帳には解いた値しか残らないので、`by-difficulty` で回した期間も流れごとに数えられる

### 切り替えと観察

- tsukumo は submodule を上げたあと、`.tw/config.toml` の `flow` を `by-difficulty` にする
- 切り替えてから opus のタスクを10件送ったら、`tw metrics --flow pstack --stages` と `--flow script --stages` の opus の行を ADR 0045「6. 観察の基準」で比べ、人が続けるかを決める。自動で値を戻さない

## 採らなかった案

- **新しいキー（例 `pstack_difficulties = ["opus"]`）で難しさごとの流れを列挙する**: 組み合わせは自由になるが、設定の面に複数選択の欄の種類が無く、`flow` との優先順位の決まりも要る。求められているのは opus だけを分ける1通りなので、値を1つ足すほうが読み手の把握が軽い
- **`/next-task` のスキルの文で difficulty を読んで分ける**: 文の規則になり、`tw plan-phases` と台帳の記録が別々に判断してずれうる。tw の1つの関数で解く仕組みを優先する

## 未決

- 観察の結果、sonnet の設計を伴うタスクも pstack 流に寄せたくなったときの選び方（`difficulty` 以外の印を使うか）は、10件の比較のあとで決める
