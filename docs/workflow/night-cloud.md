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
