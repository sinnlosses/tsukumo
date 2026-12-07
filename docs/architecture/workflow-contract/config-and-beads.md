# ワークフローの契約: 設定コマンドと Beads の欄

ステータス: **正典**。入口は `docs/architecture/workflow-contract.md`（ワークフローの契約の全体）。

責務: tsukumo が読む Beads の欄と、ワークフローが持つ設定コマンド（`tw config --schema`・`tw config set`）の形と tsukumo の使い方を持つ。
読む時: Beads アダプタが読む欄を変える、設定コマンドの欄や歯車の設定の「ワークフロー」の面を直すとき。
直す時: 読む Beads の欄・設定コマンドの形・tsukumo の使い方を変えたとき。

## Beads の欄

**タスクは Beads の組み込みの欄と、同梱の `tsukumo-plugins` が決めた metadata の属性（下の箇条の7つ）だけから作る。** 写すのは Beads アダプタ（`server/**/adapter/`）の1か所で、shared・画面・各機能の core は
一般の形（`TaskSummaryItem`・`DoneTask`）だけを扱う。属性はどれも任意で、無い・表に無い値は「無い」（または既定）として読み、課題ごと落とさない。label からは読まない。

- ID（そのまま）・題（`title`）・依存（`blocks` の依存先）
- 状態: `open` → todo・`in_progress` → doing・`deferred` → hold・`closed` → done。ほかの値は生のまま出す
- 作った時刻（`created_at`）・閉じた時刻（`closed_at`）・置き場所（`https://` で始まる `external_ref`）
- 閉じた理由（`close_reason`）: `cancelled` だけを取り下げとして読み、ほかの値は印なし。使うのは振り返りの依頼文の印と、できるようになったことの照合だけで、
  成果の数・灯り・画面の数には使わない（取り下げた課題も終えたタスクに数える。`docs/architecture/adr/0094-diary-material-and-day-fields.md`）
- metadata の `difficulty`（`haiku`・`sonnet`・`opus`）・`loopable`（`Y`・`N`）: 板に出すだけで、おすすめの選びには使わない
- metadata の `work_repo`（作業先。空でない文字列）: タスク一覧の作業先で絞る帯に使う
- metadata の `importance`・`urgency`（`high`・`normal`・`low`。無い・表に無い値は `normal`）: おすすめの並びに使う
- metadata の `draft`（`Y` のときだけエージェントが登録したドラフトの印）: 状態の「ドラフト」に使う
- metadata の `from_draft`（空でない文字列のとき、振り返りで見つけて登録した課題）: 振り返りの依頼文の印にだけ使い、値の中身は読まない
- `labels`: 字のまま並べるだけで、意味は解釈せず、並べ替え・絞り込み・色分けに使わない。属性とは別の欄
- 本文: `description`・`acceptance_criteria`・`notes` を Beads の欄の順に、tsukumo が決めた見出しで並べる

読まないもの: 担当（`assignee`）、スキルが足した独自の状態・ラベルの意味、本文の節の書式（`## やること` の段など）、ID の書き換え。

## 設定コマンド

**ワークフローは、設定の欄を `tw config --schema` で返し、`tw config set` で書かせる。**
任意の機能ではなく契約の義務で、歯車の設定の「ワークフロー」の面はこの2つだけで描いて書く。経緯は
`docs/architecture/adr/0024-no-skill-dependency.md`・`docs/architecture/adr/0025-no-project-settings.md` の「2026-10-14 の改訂」と
`docs/architecture/adr/0030-workflow-as-skill-sequence.md`（置き換え先は `docs/architecture/adr/0045-workflow-script-orchestration.md`）。

欄の形は `schema: 2`（tsukumo のサーバは `steps`・`choice`・`command`・`readonly` の欄を読み、それ以外の `kind` は読み飛ばす）。`steps`・`choice`・`command` は入力で描いて書き、`readonly` は画面から書かせず値だけで描く。引数なしの `tw config --schema` が schema 2 を返す。

ワークフローが持つもの（どちらも作業先の作業ツリーで打つ）:

| コマンド                    | 返すもの                                                                                                                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tw config --schema`        | 1行の JSON。終了コード0。`{"schema": 2, "keys": [...]}`。`keys` は画面に出す順の欄                                                                                                                                                                                       |
| `tw config set <キー> <値>` | 検査してから設定ファイルに書き、`SET\t<キー>\t<値>`（終了コード0）。知らないキー・語彙の外の値は終了コード2（stderr に理由、ファイルは変えない）。設定ファイルが無ければ `MISSING`（6）、読めなければ `INVALID`（3）                                                     |
| `tw config --json`          | 1行の JSON `{"config": "<設定ファイルの作業ツリーからの相対パス>", "keys": [{"key", "value", "source"}, ...]}`。`steps` の値は配列。今の値はここから読む。設定ファイルが無ければ `MISSING`（6）、読めなければ `INVALID`（3）。読めなかった理由は終了コードの意味で決める |

`keys` の各欄（`schema: 2`）:

| 欄                     | 意味                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                  | `set` に渡すキー。並びは `steps`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `label`・`description` | 画面に出す名前と説明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `kind`                 | `steps`（`values` の中から1つ以上を選んで並べる）・`choice`（`values` の中から1つを選ぶ）・`command`（コマンド1行）・`readonly`（画面から書かせない欄。`default`・`values` を持たない）。ほかの `kind` は読み飛ばす                                                                                                                                                                                                                                                                                      |
| `default`              | 書いていないときの値。`steps` では段の名前（スキルの全名かワークフロースクリプトのフェーズの名前）の配列で、既定の並びはワークフローが決める。`choice`・`command` では文字列で、`--json` に値が無いときはこれが今の値になる。`readonly` は持たず、今の値は `--json` の `value` を1行の文字列にしたもの（`null`・欠けと空の配列は `-`、数と真偽値は文字列、配列は要素を `, ` でつなぎ、入れ子は JSON の1行）                                                                                              |
| `values`（`steps`）    | 候補の `{ value, label, title, description }` の配列。`value` は段の名前で、スキルなら全名（`<プラグイン>:<名前>` か `<名前>`）。組み込みの3段（`implement`・`accept`・`retrospect`）の後ろに、スキルの候補として部品の契約の印を持つものが入る（`docs/architecture/workflow-contract/step-part.md`・`docs/architecture/workflow-contract/skill-sequence.md`「スキルの契約」）。`label` は識別子の名前、`title` は日本語のフェーズの名前で、`title` を返さない古い `tw` では tsukumo が `label` で埋める |

`steps` の欄の決まり:

- **空にできない。** 1つ以上が契約の縛りで、欄では表さない。tsukumo は最後の1つを外す操作を出さず、`tw config set` は空の並びを終了コード2で断る
- 同じスキルを2度並べない（`set` が終了コード2で断る）。`values` にも今の値にも無い名前の `set` も断る
- 値の文字の形は1行の JSON の文字列の配列（例: `["task-workflow:implement","task-workflow:ship"]`）。`tw config set steps '<配列>'` に渡し、
  `tw config --json` の `value` には同じ内容を配列で出す。`.tw/config.toml` では最上位の文字列の配列 `steps = ["…", "…"]` で、並びの順がそのまま実行の順
- tsukumo は `values` に無い名前が今の値にあっても消さずに並べる（スキルを外したあとの並びを失わない）

`schema` は欄を消す・意味を変えるときだけ上がる。tsukumo は `schema` が 2 の形だけを読み、それ以外は「描ける版でない」として扱う。`schema` が 2 でも `kind` が `steps`・`choice`・`command`・`readonly` でない欄は読み飛ばす（欄を足しても `schema` は上げない）。

tsukumo がすること:

- **欄は schema だけから描く。** 欄の名前・語彙・既定・スキルの名前を tsukumo は持たない。
  `steps` の候補は `values` だけから並べ（SDK の一覧も SKILL.md も読まない）、足す・消す・並べ替えは画面の下書きだけを変え、利用者が保存したときに並び全体を1回の `set` で書く（下書きのまま面を離れると黙って捨てる）
- **書くのは `tw config set` だけ。** 設定ファイル（`.tw/config.toml`）を直に読み書きしない
- **呼ぶ `tw`**: 取り込んだワークフローを載せるとき（`mount`・`partial`）と疑似セッションは取り込みの `bin/tw`、
  利用者がリンクで入れていて載せないとき（`user-installed`）は PATH の `tw`。いま走るワークフローと同じ持ち主の `tw` を呼ぶ。
  環境変数 `TSUKUMO_TW` を渡したときは、載せるかどうかに関わらずそのパスの `tw` を呼ぶ（面にもそのパスを出す。撮影と自動テスト用）。
  hook（`lap-hook`・`ask-guard`）の起こしも同じ判定で選んだ `tw` を使う。載せるときの取り込みの `bin/tw` は、`TSUKUMO_TW` が無いときだけ選ばれる
- **どのリポジトリの値かを言う。** 面の見出しの下に作業ツリー名と設定ファイルの絶対パスを出す（歯車のほかの値は利用者の好みで、リポジトリに属さない）
- **使えないときは欄を出さず、何が無いかを言う**（`docs/requirements.md` 2.3）。ナビの項目は残す:

| 状態                                                             | 面に出すこと                       |
| ---------------------------------------------------------------- | ---------------------------------- |
| `tw` が起動できない                                              | `tw` が見つからない（探した場所）  |
| `tw` が並び（schema 2）の設定コマンドを返さない                  | `tw` が設定コマンドを持たない      |
| `tw config --json` が `MISSING`                                  | このリポジトリに設定ファイルが無い |
| `tw config --json` がそのほかで失敗する（`INVALID`・古い版など） | 読めない（終了コードの意味）       |
