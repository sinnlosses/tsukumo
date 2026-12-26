# タスク運用: 作業ツリーとマージ

入口は `docs/workflow.md`（このリポジトリでのタスク運用の上乗せ）。

責務: 作業ツリーの並行、タスクに紐付かない作業のマージ、上流の文面の上限の検査、実機の Claude Code を動かす計測の作法を持つ。
読む時: 作業ツリーを並行させる、`main` へ送る、submodule の版を上げる、実機の CLI を動かして計測するとき。
直す時: 並行・マージ・上流の文面の検査・計測のこのリポジトリ固有の作法を変えたとき。

## 作業ツリーを並行させるとき

作業ツリーが分かれていれば、2つのタスクを並行して進めてよい（触る層が重なっていても選んでよい。
相手の足元のファイルは動かない。取り合いを防ぐのは Beads の着手の登録——`tw claim` が本体の
作業ツリーの `.beads` に `bd update --claim` を打つ）。**検証コマンドは並行して打ってよい**（自分の作業ツリーで走る
ので、相手の作業中の変更を拾わない）が、次の2点は tsukumo 固有の落とし穴:

- **ポートは作業ツリーで分かれない。** `pnpm run check` に含まれる `test/cli.test.ts`
  「既定ポートから上限まで全部塞がっていると…終了コード1で終わる」はポート範囲を専有して
  確かめるテストなので、並行して打つと時間切れになることがある（テスト側をポートの取り合いに
  左右されなくする直しは別のタスクで扱う。それまでは時間切れになったら打ち直す）
- **同じ作業ツリーで開発用のインスタンスを2つ起こすなら、`TSUKUMO_HOME` を分ける。** 既定は空きポートと
  `~/.tsukumo/dev/<作業ツリーの名前>/` なので、別の作業ツリーのものとは分かれるが、同じ作業ツリーの2つはホーム（
  `state.json`・あらすじと会話のアーカイブ・トークンの記録）を共有する。とくにあらすじは
  全上書きなので後に書いたほうが相手のものを丸ごと消す。分けたホームに覚えたキャラクターは
  本体のホームへは戻らない
- 自分の着手の登録が無く未コミットの変更がある作業ツリーでの `git restore`・`checkout --`・`clean`・`stash` は、
  hook `deny-foreign-restore`（`scripts/hook/lib/foreign-restore.ts`）が log-only で記録する（拒まない。手順は `docs/coding-standards/hook-rollout.md`）
- サブエージェントの外へ送る操作（GitHub への書き込み・`git push`）は、
  hook `deny-external-send`（`scripts/hook/lib/external-send.ts`）が log-only で記録する（拒まない。一覧は `docs/coding-standards/external-send.md`）
- サブエージェントの WebFetch が許可リストの外のホストを読む形は、
  hook `deny-web-fetch-host`（`scripts/hook/lib/web-fetch-host.ts`）が log-only で記録する（拒まない。記録にはホスト名だけを添える。許可リストと照らし方は `docs/coding-standards/external-send.md`「調べものの委譲先」）

## 1つの会話の中で並行させるとき（レーン）

`.tw/config.toml` の `lanes` が 2 のとき、`/next-task` は `tw lanes` が選んだ2件を1つの会話の中で並行に進める
（手順は `vendor/tsukumo-plugins/skills/next-task/lane-flow.md`、設計は ADR 0129）。タスクごとの作業ツリーと枝を
**レーン**と呼び、`AGENTS.md`「Git運用」の「自分でブランチを切らない」「新しい作業ツリーの立ち上げは人がやる」の例外として tw が作成・削除する。

- **作成**: `tw claim --lane` が、起点の作業ツリーの隣（`<起点の親>/<タスクIDの小文字>`。起点が本体なら
  `<本体の親>/<本体の名前>-<タスクIDの小文字>`）に、主ブランチの先端からタスクIDの小文字の枝で作業ツリーを作成し、
  submodule の更新と `lane_setup`（`pnpm install --offline --frozen-lockfile`）で依存を用意する。登録簿は台帳の根の `lanes/<ID>.json`
- **結び付け**: ワークフロースクリプトの agent の隔離の起動は、`.claude/settings.json` の `WorktreeCreate` の hook
  （`tw lane-hook`）がレーンの作業ツリーへ結び付ける。レーンでない隔離は `.claude/worktrees/<name>` に作成し、
  `SubagentStop` の hook が、変更が無ければ作業ツリーと枝を削除する
- **削除**: `tw finish` のマージ（`SHIPPED` のあと）か `tw release` の解放で、作業ツリー・枝・登録簿を削除する。
  `release` は差分を台帳の根の `lane-patches/` へ patch で退避してから削除する。未コミットの変更が残るなどで削除できなければ
  `LANE_KEPT` を出して残す
- **残ったとき**: 会話が途中で終わるとレーンが残る。起点の作業ツリーで `tw status --lanes` を打つと `LANE` の行
  （`ACTIVE`・`LEFTOVER`・`GONE`）で一覧が出るので、`tw release <ID>` で片付ける

## タスクに紐付かない作業を main へ送る

**`main` へ入れるまでが開発のひと区切り。** 会話で頼まれた雑多な変更も、検証（`pnpm run check`、
描画に関わるなら目視も）が済んだら自分の枝にコミットして `main` へ送る。**送ってよいか聞いて
止まらない**——未コミットのまま待つと、作業ツリーを後から使うセッションが `git restore` で
捨てうる（実際に9ファイルぶんが痕跡なく消えたことがある）。

`node scripts/dev/ship.ts`（`pnpm run ship`）を打つ。作業ツリーが clean か → `main` を出している
作業ツリーが clean か → レビュー → `git rebase main` → `pnpm run check --full` → `git -C <本体> merge --ff-only`
の順に動き、`--ff-only` が `main` の先回りで落ちたら取り込み（`rebase`）と検証をやり直す
（上限2回。超えたら止まる。レビューはやり直さない）。この作業ツリーに `tw claim` 済みの着手中のタスクがあると、`ship` は
検証より前に拒む（着手中のタスクは `tw finish` で送る。`tw status` が読めないときは拒まず進む）。

レビューは、`main` とのマージベースからの差分に `src/`・`scripts/`・`test/` のパスがあるときだけ掛かり、
文書だけの差分は省く（`REVIEW_SKIPPED` の行を出して先へ進む）。掛かると、通った印が無い限り、`ship` は同梱のレビュー役
（`vendor/tsukumo-plugins/agents/acceptor.md` の定義）を `claude -p` の子プロセスで起こして判定を待ち、
通って印が書かれるまで `rebase` へ進まない（`REVIEW_PASSED`）。

- 費用と時間: コードを触る `ship` は、レビュー役の Opus を1回使い、数分かかる（上限20分）。同じ差分を打ち直すときは印があるので起こさない
- 判定の材料: 完了条件と差分（レビュー役が `git diff`・`git log` で読む）は、子の `claude -p` を通して API に送られる。会話の中身は渡さない
- 完了条件: 会話で決めた完了条件をファイルに書き、`node scripts/dev/ship.ts --criteria-file <パス>` で渡す。渡さなければ `main..HEAD` のコミットの件名で判定させる
- 印: 共有の git dir（`git rev-parse --git-common-dir`）の下の `ship-review/` に置く。通った印は `accepted/<差分の patch-id>`
  （`rebase` をまたいでも変わらない。30日より古いものは書くときに消す）、差し戻しの回数は `rejected/<main..HEAD の最初のコミットの patch-id>`
  （直しのコミットを足しても変わらず、送り終えると次の作業の最初のコミットが変わるので切れる）

落ちた段によって次を行う。

- 自分の作業ツリーが clean でない: コミットしてから打ち直す
- `main` を出している作業ツリーが clean でない: そちらを片付けてから打ち直す
- `REVIEW_REJECTED`（レビュー役が差し戻した）: 並んだ指摘を直してコミットし、打ち直す。差し戻しは5回まで（`MAX_REJECTIONS`）
- `REVIEW_EXHAUSTED`（5回差し戻されたあとも通らなかった）: 打ち直さず、指摘を添えて人に報告して止まる
- `REVIEW_UNAVAILABLE`（レビュー役が起きない・返らない・構造化出力が判定の形でない）: 通さず止まる。下の「実機の Claude Code を動かす計測のとき」の形で CLI が応答するかを確かめてから1回だけ打ち直し、なお落ちれば人に報告する
- `git rebase main` が衝突した（`rebase --abort` 済み）: 衝突を手で解消し、コミットしてから打ち直す
- `pnpm run check --full` が落ちた: 直してから打ち直す
- やり直しの上限を超えた: `main` が速く進みすぎている。少し待つか、送る相手に相談する

### マージの列に登録してマージする

作業ツリーごとに `ship` を打つと、それぞれが `rebase` → `check --full` → `--ff-only` を独立に回し、先を越されるたびにやり直す。
列に登録すれば、取り込み・検証・マージは1つの drain が先頭から1件ずつ直列に打つ。

1. `node scripts/dev/ship.ts --enqueue` を打つ。着手中のタスク・未コミットの変更・レビュー（上の門と同じ。`--criteria-file` も渡せる）を確かめてから、
   枝名を列に登録して戻る（`QUEUED`。同じ枝が登録されていれば `ALREADY_QUEUED`）。差し戻し・判定が取れないときは登録しない
2. 続けて `node scripts/dev/ship.ts --drain` を打つ。列の先頭から、その枝を出している作業ツリーで `git rebase main` → `pnpm run check --full`、
   本体で `merge --ff-only` を打ち、列が空になるまで続ける。送った枝は `SHIPPED`、送れなかった枝は `SHIP_FAILED\t<枝>\t<理由の種類>\t<理由>` を出し、
   最後に `DRAINED`。送れなかった枝が1件でもあれば終了コード1
3. 別の drain が走っていれば `DRAIN_RUNNING\t<pid>` を出してすぐ戻る。登録した枝はその drain が拾うので、打ち直さなくてよい

- drain は作業ツリーをまたいで1つだけ走る（共有の git dir の `ship-queue/drain.lock`。持ち主の pid が死んでいれば奪う）。打つ作業ツリーは問わない
- drain はレビュー役を起こさない。`--enqueue` が書いた通った印（`ship-review/accepted/`）だけを見て、印が無ければ `review-unavailable` で送らずに次の枝へ進む。
  印の無い枝は `--enqueue` でレビューを通してから登録し直す
- `check --full` が落ちたら、drain は1回だけ打ち直す。通れば送ったうえで `flaky`、また落ちれば `real` として記録する
- 列と記録は共有の git dir の `ship-queue/` に置く。登録した枝は1件1ファイル（`<時刻>-<枝名>.entry`、中身は枝名）で、送り終えるか落ちたら消える。
  送れなかった枝と `flaky` の枝は `ship-queue/records.jsonl` に1行1件（`at`・`branch`・`outcome`・`reason`・`verify`）で残る
- 送れなかった枝は、上の「落ちた段によって次を行う」に従って直し、`--enqueue` から打ち直す

## コミット前のファイルの大きさの検査

1 ファイルが大きいと、読むたびにコンテキストを食い、編集の突き合わせも壊れやすくなる。
そこで git の `pre-commit` が、ステージした内容（インデックスの blob）の大きさを測り、
上限（6,000 トークン = 24,000 バイト。`docs/` 配下の `.md` だけ 12,000 トークン = 48,000 バイト。
1 トークン = 4 バイト）を超えるファイルの**追加**と、
すでに超えているファイルを HEAD より**大きくする**変更を stderr で**警告する**。コミットは止めない（終了コード 0）。
上限ちょうどは警告しない。縮める・同じ大きさも警告しない。名前変更は元のパスの HEAD と比べる。
Claude Code の hook は `tw finish` や `tw ship` が子プロセスで打つ `git commit` を見られないので、検査は git 側に置く。

- 超えたファイルは、`pnpm run check` の `token-limit` の段が作業ツリー全体を測って見直しのドラフトに登録する
  （`docs/coding-standards/format-and-always-on-text.md`「上限を超えたとき」）。縮める手順（拡張子ごと）はドラフトの本文に載る
- 検査から外すのは、ロックファイル・生成物・取り込んだ履歴・submodule・疑似セッションのシナリオ・バイナリ・ADR の索引（`pnpm run format` が書き直す表）。
  外すパターンは `scripts/dev/lib/token-limit.ts` の `EXEMPT_PATH_PATTERNS` 1 か所にある。
  分けられない生成物は、ここへ足すことを人に相談する
- git が失敗して判定できないときは、コミットを巻き込まずに通す
- 検査は `mise run setup`（または `node scripts/dev/install-git-hook.ts`）が共有の `.git/hooks/pre-commit` に置く。
  別の中身の `pre-commit` が既にあれば上書きしない。共有の `.git/hooks` はリポジトリの外にあるので、
  置くのは各自が本体の作業ツリーで 1 回打つ

## 上流の文面の上限を取り込む前に検査する

上流（`vendor/tsukumo-plugins`）の文面に tsukumo が課す語彙と字数の上限の検査 `node scripts/dev/upstream-text-limit.ts [<上流の根>]` は、上流の `./check.sh` が git config の `check.downstream` に登録したコマンドとして毎回実行し、submodule の版を上げるときは `tw verify` の前にも実行する。

## 実機の Claude Code を動かす計測のとき

エージェントの Bash から同梱 CLI（`claude -p`・SDK の `query`）を起こす計測は、本番の計測の前に
**数秒の上限を付けた1回の呼び出しで、CLI が応答するか**を確かめる。macOS には `timeout` コマンドが
無いので、上限は perl の alarm（外側）か node の `AbortController`（内側）で付ける。実機で通った形:

```bash
perl -e 'alarm 15; exec @ARGV' claude -p "1と答えて"   # 7秒で応答、exit=0
```

SDK の `query` は `maxTurns: 1` と `AbortController`（20秒）を付けて同じ形で打ち、3.6秒で応答した。

過去の計測では、CLI がキーチェーンの読み出し待ちで無音のまま止まり、原因の特定に5回打ち、止まった
9本のプロセスが残った。再確認では止まらなかったので、**止まる条件は特定できていない**
（条件つきで起きるのだろう）。

- 見分け方: 応答が上限を超えたら、止まったプロセスに `sample <pid>` を打ち、`SecItemCopyMatching`
  （キーチェーンの読み出し待ち）が出るかを見る。これは止まったときの観測で、再確認では止まらず、
  この見分けは実機で確かめていない
- 止め方: 残った子のプロセスの kill は auto mode に拒まれる。エージェントは止めずに、止まった事実と
  pid を報告に書いてメインに委譲する
