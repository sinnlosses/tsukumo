# タスク運用：このリポジトリでの上乗せ

**運用の正典は `~/.claude/skills/task-model/` の `WORKFLOW.md`**（複数のプロジェクトで
共通。フィールド定義・`summary` の書き方・`difficulty` の基準・結果の書き方・
コミットメッセージ・ドラフトの課題は、すべてそちらにある）。
プロジェクト固有の値は `.tw/config.toml` が持つ（このリポジトリでは
検証コマンド = `pnpm run check`、整形コマンド = `pnpm run format`、タスクの保存先 = Beads、
トラッカー = GitHub の `sinnlosses/tsukumo` と Project 1）。

ここに残すのは、**共通版が知らないこのリポジトリの事情**だけ。

責務: タスク運用の共通版（`task-model` スキルの `WORKFLOW.md`）に対する、このリポジトリ
固有の上乗せを持つ。
読む時: タスクを書く・レビューする、作業ツリーを並行させる、tsukumo を起こすとき。
直す時: このリポジトリ固有の運用（`loopable` の判定・`summary` の長さなど）を変えたとき。

## このファイルの読み方

節の本文は子のファイル（`docs/workflow/`）にある。下の目次で子を1つ特定し、その子のファイルを丸ごと読む。

## 目次

この表は `pnpm run format` が子のファイルの責務の行から書き直すので、手で直さない。

| ファイル                              | 説明                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `docs/workflow/loop-stages.md`        | 夜間の掃除や自動の振り返りのような新しい `/loop` の流れを入れる順序と、段階を上げる条件を持つ。                                |
| `docs/workflow/loopable.md`           | `loopable` を `"Y"` にしてよい範囲と、tsukumo を起こして確かめるときの作法・hook を持つ。                                      |
| `docs/workflow/night-cloud-trial.md`  | 夜間の実装を Claude Projects に任せる試行の、下見の依頼文と結果、夜ごとの記録を持つ。                                          |
| `docs/workflow/night-cloud.md`        | 夜間の実装とレビューを Claude Projects（claude.ai/code のクラウドのプロジェクト）に任せる試行の、環境の設定と手順を持つ。      |
| `docs/workflow/reference-material.md` | 指示で参考に示された画像・ディレクトリを、タスクにする時点で残す手順を持つ。                                                   |
| `docs/workflow/task-writing.md`       | `plan-tasks` と `next-task` が共通版の手順に加えて守る、このリポジトリ固有の書き方・レビューの仕方と、`summary` の長さを持つ。 |
| `docs/workflow/worktree-and-ship.md`  | 作業ツリーの並行、タスクに紐付かない作業のマージ、上流の文面の上限の検査、実機の Claude Code を動かす計測の作法を持つ。        |

## シェルでの書き込みの拒否

シェルでの書き込みの拒否は tsukumo の hook（`scripts/hook/bash-guard.ts` の `findWorktreeShellWriteDenial`。記録の hook 名は `deny-sed-in-place`）が持ち主で、`.tw/config.toml` の `shell_write_guard = "project"` により tw は `SHELL_WRITE` を見ない。

拒む理由は、規則のキー（`scripts/hook/lib/shell-write-rule.ts` の `findDeniedBashRule` が返すもの）の組ごとに次のとおり。

- `sed-in-place`・`perl-in-place`・`python-write`: 置換が当たりを取り違えて意図と違う中身を残しても、差分を読むまで見えない
- `redirect-write`・`tee-write`・`copy-write`・`node-write`: 作業ツリーの外で組み立てた中身を書き戻す回り道。手を1つずつ塞ぐのでは追いつかないので、中身の出どころではなく書き先が作業ツリーの中かで判定する
- 末尾が `-unresolved` のもの: 書き先が変数やコマンド置換で決まり、展開しないと分からないので、作業ツリーの中への書き込みとみなす

拒否は直し方を返すが、拒まれた1回は空振りになる。拒まれる前に届く経路は `AGENTS.md`「コーディング規約」の1行（作業ツリーのファイルは Edit・Write で書く）で、メインにも委譲先にも最初に載る。

## 関連

- 手順そのもの: `next-task` スキルの手順（`tw claim`）と、`task-workflow` スキルの `SKILL.md`「手順」（`tw done` / `tw ship`）。
  **tsukumo 独自の上乗せは無い**（過去の覆しは `docs/history/decision.md` に残してある）
- 運用の正典: `~/.claude/skills/task-model/WORKFLOW.md`
- 過去の判断の経緯: `docs/history/decision.md`。完了タスクは `tw show <ID>`
