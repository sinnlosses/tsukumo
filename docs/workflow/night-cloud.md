# タスク運用: 夜間の実装を Claude Projects に任せる

入口は `docs/workflow.md`（このリポジトリでのタスク運用の上乗せ）。

責務: 夜間の実装だけを Claude Projects（claude.ai/code のクラウドのプロジェクト）に任せる試行の、環境の設定と手順を持つ。
読む時: クラウドのスレッドにタスクを渡すとき、クラウドの環境を作成・更新するとき。
直す時: 環境の設定・導入する道具・渡し方を変えたとき。

## 任せる範囲

- クラウドのスレッドが行うのは、実装・検証・作業ブランチへの push まで
- `main` への push、`tw` の着手と完了、Beads・Issue・Project 1 の更新は、朝に手元で行う
- 段階は `docs/workflow/loop-stages.md` の1（手のリハーサル）。自動の起動は入れない

理由: スレッドは `.claude/settings.json` のフックと権限規則を適用しないので、`bash-guard` などの検査が効かない。GitHub の GraphQL も拒否されるので、`tw sync` は Project 1 を更新できない。

## 環境の設定

claude.ai/code で新しい環境を作成し、次の値を入れる。

| 欄                    | 値                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| Network access        | `Limited`。「Allow package managers」は有効のまま                                                            |
| Allowed domains       | `cdn.playwright.dev` と `playwright.download.prss.microsoft.com`（ブラウザの配布元。既定の許可リストに無い） |
| Setup script          | `scripts/dev/cloud-setup.sh` の全文                                                                          |
| Environment variables | なし                                                                                                         |
| Network secrets       | なし                                                                                                         |

プロジェクトには `sinnlosses/tsukumo` と、サブモジュールの `sinnlosses/tsukumo-plugins` の2つを接続する。接続していないリポジトリへの GitHub の API とソースの取得は、プロキシが拒否する。環境は「Project settings > Environment」で選ぶ。

`scripts/dev/cloud-setup.sh` の版の値は、Node と pnpm を `mise.toml`、bd を `.github/workflows/ci.yml`、Playwright を `pnpm-lock.yaml` と同じにする。どれかを上げたら、スクリプトを直して環境に貼り直す。

## 夜の引き渡し

渡すタスクは、名指すファイルが重なるものだけを同じブランチに積む。この並びをチェーンと呼び、1チェーンを1スレッド・1ブランチが担当する。チェーンどうしは同じ `main` のコミットから分岐して並行に進む。

### 組み方

`scripts/dev/night-handoff.ts` が、着手の順に候補を1件ずつ見て組む。

- 候補は、`loopable` が Y で着手できるタスクと、同じ作業ツリーで着手済みのタスク
- 名指すファイルが重なるチェーンが無ければ新しいチェーンを始め、1本ならその末尾に積み、2本以上なら見送る。ディレクトリの名指しは、その下の全ファイルと重なると見なす
- 上限は合計3件・2チェーン・1チェーン2件。引数で変更できる
- 渡さないタスク: 作業先が別のリポジトリのもの、harness の面（`vendor/tsukumo-plugins/skills/task-model/WORKFLOW.md` の表）を名指すもの、`docs/architecture/adr` を名指すもの（番号がチェーン間で重複する）、名指すファイルが無いもの

### 手順

1. 夜間専用の作業ツリーで行う。着手の記録がある作業ツリーでは参照の更新が制限されるので、`main` を持つ本体の作業ツリーは使わない。朝の取り込みが済むまで、ほかの作業にも使わない。作業ツリーのブランチ名は `night` 以外にする。`night` というブランチがあると、git は `night/<日付>` を作成できない
2. 並びを確認する: `node scripts/dev/night-handoff.ts`。見送ったタスクは理由つきで出る
3. 書き出す: `node scripts/dev/night-handoff.ts --write`。並びの `plan.json` とタスクごとの全文 `<ID>.md` だけを入れた、親の無いコミット1つのブランチ `night/<日付>` ができる。作業ツリーと index は変わらない
4. 出力されたコマンドを順に打つ
   1. `tw claim <ID>` をタスクごとに打つ。`TAKEN` か `NOT_READY` なら、そのタスクを `--exclude` に加え、`--write --force` で作り直す。加わったタスクにも着手する
   2. `git push origin main night/<日付>` を利用者が打つ。タスクの全文が公開されるので、打つ前に `git show night/<日付>:<ID>.md` で中身を確認する。push のあとは作り直さない
5. チェーンの数だけスレッドを起動し、出力された依頼文を1つずつ渡す

## スレッドの指示

クラウドのスレッドは、担当のブランチ `claude/night-<日付>-<字>` と引き渡しのブランチ `night/<日付>` を依頼文で受け取り、次に従う。

### 開始時

1. `git fetch origin` を実行し、`git show origin/night/<日付>:plan.json` で、担当のブランチのタスクの並びと `base`（基点のコミット）を読む
2. 担当のブランチが GitHub にあれば、その先端から再開する: `git switch -C <担当> origin/<担当>`。無ければ基点から作成する: `git switch -c <担当> <base>`
3. `git log --format=%s <base>..HEAD` に件名が `<ID>:` で始まるコミットがあるタスクは、処理済みとして飛ばす
4. `node -v` が `mise.toml` の版でなければ、以降のコマンドの前に `PATH=/opt/node26/bin:$PATH` を付ける
5. `git submodule update --init` と `pnpm install --frozen-lockfile` を実行する

### 1タスクごと

1. `git show origin/night/<日付>:<ID>.md` を読み、「やること」を実装する。本文が指示する `tw` のコマンド・委譲・レビューは行わない
2. `pnpm run format` のあと、下の「判断」の検証を実行する。合否の基準も「判断」に従う
3. 変更を1コミットにする。件名は `<ID>: <題>`、本文の末尾の段落に `Night-Status: done` を書く。実行できなかった確認（E2E・目視）は、本文に「未確認: 」で始まる行で書く
4. すぐに `git push origin <担当>` を実行し、次のタスクへ進む

### 完了できないとき

検証が合格しない、「やること」が実際のコードと合わない、利用者の判断が要る、のどれかなら、そのタスクを停止する。

1. 未コミットの変更を破棄する: `git restore --staged --worktree .` と `git clean -fd`
2. 最後のコミットの上に、変更を含まないコミットを積む: `git commit --allow-empty`。件名は `<ID>: 停止`、本文に理由、末尾の段落に `Night-Status: stopped` を書く
3. push して、次のタスクへ進む

### 禁止

- `main` への push、force push
- `tw`・`bd` の実行、Issue・PR・Project の変更
- 担当以外のブランチの変更、担当以外のチェーンのタスクの実装
- コミット・ログへの認証情報と環境変数の値の記載

## 朝の取り込み

クラウドのコミットは、夜の引き渡しで着手した作業ツリーで、1タスクずつ `main` に取り込む。チェーンのブランチをそのままマージすることはしない。取り込んだタスクは `tw finish` が Beads と GitHub の Issue の両方を更新する。着手前に戻したタスクは `tw release` が Beads だけを更新するので、Issue は後片付けの `tw sync` で更新する。

### 一覧

`git fetch origin --prune` のあと `node scripts/dev/night-intake.ts` を実行する。リモートのブランチをいまの `main` と突き合わせ、次の行を出す。

| 行        | 意味                                                                                             | すること                                                                        |
| --------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `TAKE`    | 取り込むタスク。上から順に取り込む。コンフリクトするファイルも出る                               | 下の「1タスクごと」                                                             |
| `STOPPED` | クラウドが停止したタスク                                                                         | `git show <コミット>` で理由を読み、`tw release <ID>` で着手前に戻す            |
| `LANDED`  | `main` に取り込み済みのタスク                                                                    | なし                                                                            |
| `PROBLEM` | 計画と違う点（計画に無いコミット、`Night-Status` の無いコミット、push されていないチェーンなど） | 原因を確認する。取り込むコミットが特定できないタスクは `tw release <ID>` で戻す |

並びは、コンフリクトの無いチェーンが先で、チェーンの中はコミットの順。取り込むたびに `main` が進んでコンフリクトの有無が変わるので、1件ごとに一覧を出し直す。

### 1タスクごと

1. 作業ツリーに未コミットの変更が無いことを確認し、`git merge --ff-only main` で `main` の先端に合わせる
2. `git show <コミット>` で変更と「未確認: 」の行を読む
3. `git cherry-pick --no-commit <コミット>` で変更だけを載せる。コンフリクトしたら、下の「コンフリクトの解消」に従う
4. `tw step <ID> 1` から番号を順に上げ、`LAST_STEP` が出るまで実行する。クラウドは `tw` を実行しないので、フェーズの記録が無い。記録が欠けていると、6 が `NOT_LAST_STEP` で停止する
5. `tw verify` を実行する。クラウドで実行できなかった E2E もここで実行される。「未確認: 」の目視も行う
6. `tw accept <ID>` の出力を作業ツリーの外のファイルに保存する。`REVIEW` の行があれば、`tw brief acceptor <ID> --accept-file <そのファイル>` の出力の2行目以降を依頼文にして、`tsukumo-workflow:acceptor` のエージェントにレビューを依頼する。`SKIP` の行なら、差分を自分で読んで「完了条件」と照合する
7. 結果のファイルを作業ツリーの外に書く。`- 振り返り: 設定で外した` の行は必須で、「完了条件」に `[目視]` の印があれば `- 目視: <確認した内容>` の行も必須。クラウドのコミットの本文は `main` のコミットに引き継がれないので、残す内容もここに書く
8. `tw finish <ID> --reflection skipped --result-file <結果のファイル> --message '<題>'` を実行する。`SHIPPED` が出たら一覧に戻る

検証かレビューで不合格なら、この作業ツリーで直して 5 からやり直す。直せなければ「取り込みをやめるとき」に従う。

### コンフリクトの解消

- 生成物は手で解消しない。`git checkout --ours -- <パス>` で `main` 側に戻し、ほかのファイルを解消したあとに生成し直す。コマンドは、整形と索引が `pnpm run format`、E2E のモックが `pnpm run test:e2e:update`、CSS の型が `pnpm run css-types`、ビルドの成果物が `pnpm run build`
- それ以外は、両方のタスクの「完了条件」を読み、両方を満たす形に解消する。解消したファイルは `git add <パス>` で登録する
- 両方を満たす形が無ければ、取り込みをやめる

### 取り込みをやめるとき

1. 載せた変更を破棄する: `git restore --staged --worktree .` と `git clean -fd`。破棄するのは、この作業ツリーに載せたコミットの変更だけ
2. `tw release <ID>` で着手前に戻す。次の夜か手元の作業で、いまの `main` から実装し直す
3. 一覧の判定は、やめたタスクも載せた前提で出る。同じチェーンの後続は、やめたタスクの変更に依存していることがあるので、`git cherry-pick --no-commit` がコンフリクトせず、`tw verify` が合格したときだけ取り込む。どちらかを満たさなければ、後続も 1 と 2 で戻す

### 後片付け

渡したすべてのタスクが完了か着手前になったことを `tw status --all` で確認し、`tw sync` で着手前に戻したタスクを GitHub に反映する。そのあと、利用者が次を実行する。一覧は着手の状態を見ないので、着手前に戻したタスクも `TAKE`・`STOPPED` の行に残る。ブランチを削除するとクラウドのコミットは参照できなくなるので、やめたタスクの変更を参考に残すなら、削除を後に回す。

- `git push origin main`
- `git push origin --delete night/<日付> <チェーンのブランチ>…`
- `git branch -D night/<日付>`

## 下見の依頼文

スレッドを1つ起動し、次の文をそのまま渡す。

```text
このリポジトリの検証がこの環境で完了するかを下見する。コードは変更しない。main への push、tw の実行、force push はしない。
失敗しても回避策を作らず、失敗した工程とエラーの要点を記録して、続けられる項目へ進む。
node -v が v26.10.0 でなければ、以降のコマンドの前に PATH=/opt/node26/bin:$PATH を付ける。

1. tsukumo の clone の根で、node -v・pnpm -v・bd --version・nproc・free -g・df -h . を実行する
2. git submodule update --init を実行したあと git submodule status を実行し、vendor/tsukumo-plugins の行の先頭に - が無いことを確認する
3. pnpm install --frozen-lockfile を実行する（ブラウザの取得と組み立ても行われる）
4. pnpm run typecheck、pnpm run lint、pnpm run format:check、pnpm run test を順に実行し、それぞれの所要と結果を記録する
5. pnpm run check --full をバックグラウンドで実行し、完了まで待つ。所要、終了コード、10分を超えても結果が届いたかを記録する
6. git switch -c claude/night-probe のあと、git commit --allow-empty -m "クラウドの下見" で空のコミットを作成し、git push origin claude/night-probe を実行する

最後に、1〜6 の結果を「項目 | 結果 | 所要 | エラーの要点」の表1つで返す。認証情報と環境変数の値は書かない。
```

合格は、2・3・6 が成功し、4 か 5 のどちらかが完了すること。5 が完了しなければ、クラウドの検証は 4 の範囲（CI の `check` と同じ）にし、E2E は朝の手元で行う。

## 下見の結果

コミット `692487934` を対象に、1スレッドで実行した値。出どころはスレッドの実行ログ。資源は 4 コア・メモリ 15GB（空き 13GB）・ディスクの空き 59GB。

| 項目                              | 結果          | 所要    | 内容                                                                                |
| --------------------------------- | ------------- | ------- | ----------------------------------------------------------------------------------- |
| セットアップスクリプト            | 成功          | 32秒    | 約5分の上限に収まる                                                                 |
| 1. 版の確認                       | 成功          | 数秒    | 既定の `node` は v22.24.0。`PATH` を付けると v26.10.0                               |
| 2. submodule                      | 成功          | 0.9秒   | `vendor/tsukumo-plugins` を取得できた                                               |
| 3. `pnpm install`                 | 成功          | 20秒    | ブラウザの取得と組み立てを含む                                                      |
| 4. `typecheck`                    | 成功          | 13秒    |                                                                                     |
| 4. `lint`                         | 成功          | 15秒    |                                                                                     |
| 4. `format:check`                 | 成功          | 0.4秒   |                                                                                     |
| 4. `test`                         | 8件が失敗     | 5分14秒 | 15,208件中 15,192件が成功、8件がスキップ                                            |
| 5. `check --full`                 | 同じ8件が失敗 | 6分38秒 | E2E は159件中153件で停止し、その範囲の失敗は0件。バックグラウンド実行の結果は届いた |
| 6. `claude/night-probe` への push | 成功          | 1.8秒   |                                                                                     |

### 見つかった制約

- スレッドは root で動作する。`chmod` で読み書きを禁止して失敗を確認するテストは、root が権限を無視するので失敗する。該当は次の7ファイルの8件
  - `test/server/adapter/lib/optional-file.test.ts`
  - `test/server/chat/adapter/chat-summary.test.ts`
  - `test/server/chat/adapter/persona-memory-atomic.test.ts`
  - `test/server/diary/adapter/diary.test.ts`
  - `test/server/item/adapter/item-store.test.ts`
  - `test/server/report/adapter/user-plain-word-procedure.test.ts`
  - `test/server/session/adapter/remembered-default.test.ts`
- 単体テストが失敗すると `check --full` は E2E を途中で停止する。E2E の全件がクラウドで成功するかは未確認
- 10分を超えるコマンドの結果が届くかは未確認。どの検証も10分未満で終了した

### 判断

上の合格の条件は満たしていない。2・3・6 は成功したが、4 と 5 はどちらも終了コード 1 で終わった。それでも続行する。理由は、失敗した8件の原因が root での実行に限られ、同じコミットの CI の `check` は成功していて、残りの単体テストと型検査・lint・整形は最後まで実行できたこと。

クラウドで実行する検証は `typecheck`・`lint`・`format:check`・`test` の4つ（CI の `check` と同じ）とし、E2E は朝に手元の `tw verify` で実行する。

`test` は、失敗が上の7ファイルの権限のテストだけなら合格とする。ほかの失敗が1件でもあれば不合格とする。タスクがこの7ファイルか、そのテスト対象を変更したときは、朝の手元の結果で判定する。
